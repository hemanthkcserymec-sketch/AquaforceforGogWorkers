import { NextResponse } from "next/server";
import crypto from "crypto";
import Razorpay from "razorpay";
import { orderStore, PromecOrder } from "@/lib/orderStore";
import { executeOrderFulfillment } from "@/lib/fulfillment";
import { ensureOrderInvoiceNumber } from "@/lib/orderSequence";
import { calculateOrderPricing } from "@/lib/pricing";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    let body: any = {};
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    const {
      orderId, // Promec internal order ID
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      customer: bodyCustomer,
    } = body;

    const rzpOrderId = razorpayOrderId;

    if (!orderId && !rzpOrderId) {
      return NextResponse.json(
        {
          error: "Missing required order identifier: orderId or razorpayOrderId",
        },
        { status: 400 }
      );
    }

    const key_secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    const key_id = (
      process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || ""
    ).trim();

    if (!key_secret || !key_id) {
      return NextResponse.json(
        { error: "Razorpay credentials not configured on server" },
        { status: 500 }
      );
    }

    const razorpay = new Razorpay({
      key_id,
      key_secret,
    });

    // 1. Locate Promec internal order (with Razorpay auto-recovery fallback)
    let order = orderId ? await orderStore.getOrderById(orderId) : null;
    if (!order && rzpOrderId) {
      order = await orderStore.getOrderByRazorpayOrderId(rzpOrderId);
    }

    if (!order && (rzpOrderId || razorpayPaymentId)) {
      try {
        let fetchedOrder: any = rzpOrderId
          ? await razorpay.orders.fetch(rzpOrderId).catch(() => null)
          : null;
        const fetchedPayment: any = razorpayPaymentId
          ? await razorpay.payments.fetch(razorpayPaymentId).catch(() => null)
          : null;
        if (!fetchedOrder && fetchedPayment?.order_id) {
          fetchedOrder = await razorpay.orders.fetch(fetchedPayment.order_id).catch(() => null);
        }

        const notes = fetchedOrder?.notes || fetchedPayment?.notes || {};
        const recoveredId = notes.promecOrderId || notes.orderId || orderId || `PROMEC-REC-${Date.now()}`;
        const rawAddr = String(notes.shippingAddress || "").split("|").map((s: string) => s.trim());
        const rawVariant = String(notes.variantName || "").split("|").map((s: string) => s.trim());
        const method =
          (notes.paymentMethod as PromecOrder["payment"]["method"]) || "FULL_ONLINE";
        const qty = Number(notes.quantity) || 1;
        const pricingRes = calculateOrderPricing({
          variantId: rawVariant[0] || "aquaforce-1400",
          colorName: notes.color || "Yellow",
          quantity: qty,
          paymentMethod: method,
        });
        if (!pricingRes.success) throw new Error(pricingRes.error);
        const pricing = pricingRes.data;
        const totalInINR = Number(notes.orderTotalInINR) || pricing.finalTotalInINR;
        const reqPaise = Number(fetchedOrder?.amount || pricing.amountRequiredInPaise);

        order = await orderStore.createOrder({
          id: recoveredId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          orderStatus: "pending_payment",
          customer: {
            fullName: notes.customerName || bodyCustomer?.fullName || "Customer",
            phone: notes.customerPhone || fetchedPayment?.contact || bodyCustomer?.phone || "",
            email: notes.customerEmail || fetchedPayment?.email || bodyCustomer?.email || "",
            altPhone: notes.customerAltPhone || bodyCustomer?.altPhone || undefined,
            gstNumber: notes.customerGst || bodyCustomer?.gstNumber || undefined,
            shippingAddress: rawAddr[0] || bodyCustomer?.shippingAddress || "Address on file",
            city: rawAddr[1] || bodyCustomer?.city || "",
            state: rawAddr[2] || bodyCustomer?.state || "Maharashtra",
            pincode: rawAddr[3] || bodyCustomer?.pincode || "440016",
            customerType: "commercial",
          },
          items: [
            {
              productId: pricing.variant.id,
              productName: pricing.variant.name,
              variantId: pricing.variant.id,
              variantName: rawVariant[1] || pricing.variant.name,
              color: pricing.color.name,
              quantity: qty,
              unitPriceInINR: pricing.unitPriceInINR,
              unitMrpInINR: pricing.unitMrpInINR,
              totalAmountInINR: totalInINR - pricing.codFeeInINR,
            },
          ],
          pricing: {
            subtotalInINR: pricing.subtotalInINR,
            discountInINR: pricing.discountInINR,
            shippingFeeInINR: pricing.shippingFeeInINR,
            handlingFeeInINR: pricing.handlingFeeInINR,
            codFeeInINR: pricing.codFeeInINR,
            finalTotalInINR: totalInINR,
            currency: "INR",
          },
          payment: {
            method,
            provider: "RAZORPAY",
            status: "pending",
            razorpayOrderId: fetchedOrder?.id || rzpOrderId,
            amountRequiredInPaise: reqPaise,
            amountPaidInPaise: 0,
            amountDueInPaise: method === "COD_ADVANCE" ? Math.max(0, totalInINR * 100 - reqPaise) : 0,
          },
          fulfillment: { status: "pending" },
          processedWebhookEvents: [],
        });
      } catch (recErr: any) {
        console.warn("[Payment Verify] Auto-recovery failed:", recErr?.message || recErr);
      }
    }

    if (!order) {
      return NextResponse.json(
        { error: `Order record not found for Order ID: ${orderId || rzpOrderId}` },
        { status: 404 }
      );
    }

    const activeRzpOrderId = rzpOrderId || order.payment.razorpayOrderId;

    // Check if order was already confirmed (e.g. by Webhook); ensure invoice number & retry any missed channels
    if (order.orderStatus === "confirmed" && order.payment.status === "captured") {
      const invoiceNumber = await ensureOrderInvoiceNumber(order.id);
      let waybill = order.fulfillment?.waybill || "";
      let shipmentId = order.fulfillment?.shipmentId || "";
      const hasEmail = Boolean(order.customer?.email?.includes("@"));
      const needsRecovery =
        !order.fulfillment?.waybill ||
        !order.fulfillment?.googleSheetSynced ||
        !order.fulfillment?.whatsappSent ||
        (hasEmail && (!order.fulfillment?.invoiceEmailSent || !order.fulfillment?.emailSent));
      if (order.fulfillment?.status !== "processing" && needsRecovery) {
        const res = await executeOrderFulfillment(order.id);
        waybill = res.waybill || waybill;
        shipmentId = res.shipmentId || shipmentId;
      }
      return NextResponse.json({
        success: true,
        orderId: order.id,
        invoiceNumber,
        paymentId: order.payment.razorpayPaymentId || "",
        waybill,
        shipmentId,
      });
    }

    // BRANCH A: Direct UPI Intent / Dynamic QR verification (polling via Razorpay API)
    if (!razorpaySignature || !razorpayPaymentId) {
      if (!activeRzpOrderId) {
        return NextResponse.json(
          { error: "Missing Razorpay order ID for status check" },
          { status: 400 }
        );
      }

      try {
        let capturedOrAuthPayment: any = null;
        let failedPayment: any = null;
        const targetPaymentId = razorpayPaymentId || order.payment.razorpayPaymentId;

        if (targetPaymentId) {
          try {
            const directP: any = await razorpay.payments.fetch(targetPaymentId);
            if (directP && directP.order_id === activeRzpOrderId) {
              if (directP.status === "captured" || directP.status === "authorized") {
                capturedOrAuthPayment = directP;
              } else if (directP.status === "failed") {
                failedPayment = directP;
              }
            }
          } catch (e: any) {
            console.warn("[Payment Verify] Direct payment fetch warning:", e?.message);
          }
        }

        if (!capturedOrAuthPayment) {
          const paymentsResponse: any = await razorpay.orders.fetchPayments(activeRzpOrderId);
          const paymentsList = paymentsResponse?.items || [];
          capturedOrAuthPayment = paymentsList.find(
            (p: any) => p.status === "captured" || p.status === "authorized"
          );
          if (!capturedOrAuthPayment && !failedPayment && !targetPaymentId) {
            const hasPendingAttempt = paymentsList.some((p: any) => p.status === "created");
            if (!hasPendingAttempt) {
              failedPayment = paymentsList.find((p: any) => p.status === "failed") || null;
            }
          }
        }

        if (!capturedOrAuthPayment && order.payment.qrCodeId) {
          try {
            const qrPayments: any = await (razorpay as any).qrCode.fetchAllPayments(order.payment.qrCodeId);
            const qrList = qrPayments?.items || [];
            capturedOrAuthPayment = qrList.find(
              (p: any) => p.status === "captured" || p.status === "authorized"
            );
          } catch (qrErr: any) {
            console.warn("[Payment Verify] qrCode fetchAllPayments warning:", qrErr?.message || qrErr);
          }
        }

        if (capturedOrAuthPayment) {
          let paymentDetails = capturedOrAuthPayment;

          // Verify expected payment amount
          if (paymentDetails.amount && Number(paymentDetails.amount) < order.payment.amountRequiredInPaise) {
            console.error("[Payment Verify] UPI payment amount mismatch:", {
              expected: order.payment.amountRequiredInPaise,
              received: paymentDetails.amount,
            });
            return NextResponse.json(
              { error: "Payment amount does not match expected order amount" },
              { status: 400 }
            );
          }

          if (paymentDetails.status === "authorized") {
            try {
              paymentDetails = await razorpay.payments.capture(
                paymentDetails.id,
                order.payment.amountRequiredInPaise,
                "INR"
              );
            } catch (capErr: any) {
              console.error("[Payment Verify] UPI Auto-capture error:", capErr);
            }
          }

          if (paymentDetails.status === "captured") {
            const invoiceNumber = await ensureOrderInvoiceNumber(order.id);
            const freshOrder = (await orderStore.getOrderById(order.id)) || order;
            if (freshOrder.orderStatus !== "confirmed" || freshOrder.payment.status !== "captured") {
              await orderStore.updateOrder(order.id, {
                invoiceNumber,
                orderStatus: "confirmed",
                payment: {
                  ...freshOrder.payment,
                  invoiceNumber,
                  status: "captured",
                  mode: paymentDetails.method?.toUpperCase() || "UPI",
                  razorpayPaymentId: paymentDetails.id,
                  amountPaidInPaise: freshOrder.payment.amountRequiredInPaise,
                  capturedAt: freshOrder.payment.capturedAt || new Date().toISOString(),
                },
              });
            }

            const fulfillmentResult = await executeOrderFulfillment(order.id);
            return NextResponse.json({
              success: true,
              orderId: order.id,
              invoiceNumber: fulfillmentResult.invoiceNumber || invoiceNumber,
              paymentId: paymentDetails.id,
              waybill: fulfillmentResult.waybill || freshOrder.fulfillment.waybill || "",
              shipmentId: fulfillmentResult.shipmentId || freshOrder.fulfillment.shipmentId || "",
            });
          }
        }

        if (failedPayment) {
          return NextResponse.json({
            success: false,
            status: "failed",
            canRetry: true,
            failedPaymentId: failedPayment.id,
            error:
              failedPayment.error_description ||
              failedPayment.error_reason ||
              "UPI payment was declined or cancelled. Please try again.",
          });
        }
      } catch (fetchOrderErr: any) {
        console.warn("[Payment Verify] Polling Razorpay orders error:", fetchOrderErr.message);
      }

      return NextResponse.json({
        success: false,
        status: "pending",
        message: "Payment is pending completion in customer UPI app",
      });
    }

    // BRANCH B: Cryptographic HMAC SHA-256 Signature Verification
    const expectedSignature = crypto
      .createHmac("sha256", key_secret)
      .update(`${activeRzpOrderId}|${razorpayPaymentId}`)
      .digest("hex");

    const isAuthentic =
      expectedSignature.length === razorpaySignature.length &&
      crypto.timingSafeEqual(
        Buffer.from(expectedSignature, "utf-8"),
        Buffer.from(razorpaySignature, "utf-8")
      );

    if (!isAuthentic) {
      console.error("[Payment Verify] Signature mismatch:", {
        expected: expectedSignature,
        received: razorpaySignature,
      });

      await orderStore.updateOrder(order.id, {
        payment: {
          ...order.payment,
          status: "failed",
          failureReason: "HMAC signature verification failed",
        },
      });

      return NextResponse.json(
        { success: false, error: "Payment signature verification failed" },
        { status: 400 }
      );
    }

    // 3. Double-check with Razorpay API (Contract Requirement)
    let paymentDetails: any;
    try {
      paymentDetails = await razorpay.payments.fetch(razorpayPaymentId);
    } catch (fetchErr: any) {
      console.error("[Payment Verify] Failed to fetch payment from Razorpay API:", fetchErr);
      return NextResponse.json(
        { error: `Failed to retrieve payment from Razorpay: ${fetchErr.message}` },
        { status: 502 }
      );
    }

    if (paymentDetails.order_id !== activeRzpOrderId) {
      console.error("[Payment Verify] Payment order ID mismatch:", {
        expected: activeRzpOrderId,
        received: paymentDetails.order_id,
      });
      return NextResponse.json(
        { error: "Payment record does not match the referenced order" },
        { status: 400 }
      );
    }

    // Verify expected payment amount
    if (paymentDetails.amount && Number(paymentDetails.amount) < order.payment.amountRequiredInPaise) {
      console.error("[Payment Verify] Payment amount mismatch:", {
        expected: order.payment.amountRequiredInPaise,
        received: paymentDetails.amount,
      });
      return NextResponse.json(
        { error: "Payment amount does not match expected order amount" },
        { status: 400 }
      );
    }

    // Handle authorization vs captured
    if (paymentDetails.status === "authorized") {
      try {
        console.log(`[Payment Verify] Payment ${razorpayPaymentId} is authorized. Capturing...`);
        paymentDetails = await razorpay.payments.capture(
          razorpayPaymentId,
          order.payment.amountRequiredInPaise,
          "INR"
        );
      } catch (captureErr: any) {
        console.error("[Payment Verify] Capture failed:", captureErr);
        return NextResponse.json(
          { error: `Payment capture failed: ${captureErr.message}` },
          { status: 500 }
        );
      }
    }

    if (paymentDetails.status !== "captured") {
      return NextResponse.json(
        {
          error: `Payment is not in captured state. Current status: ${paymentDetails.status}`,
        },
        { status: 400 }
      );
    }

    // 4. Allocate Sequential Invoice Number & Update Promec Order State
    const invoiceNumber = await ensureOrderInvoiceNumber(order.id);
    const discountInPaise = Number(paymentDetails?.discount || 0);
    const discountInINR = Math.round(discountInPaise / 100);
    const grossAmountInINR = Math.round(order.payment.amountRequiredInPaise / 100);
    const netSettlementInINR = grossAmountInINR - discountInINR;

    const freshOrder = (await orderStore.getOrderById(order.id)) || order;
    if (freshOrder.orderStatus !== "confirmed" || freshOrder.payment.status !== "captured") {
      await orderStore.updateOrder(order.id, {
        invoiceNumber,
        orderStatus: "confirmed",
        payment: {
          ...freshOrder.payment,
          invoiceNumber,
          status: "captured",
          mode: paymentDetails.method?.toUpperCase() || freshOrder.payment.mode,
          razorpayPaymentId,
          razorpaySignature,
          amountPaidInPaise: freshOrder.payment.amountRequiredInPaise,
          capturedAt: freshOrder.payment.capturedAt || new Date().toISOString(),
          ...(discountInINR > 0
            ? {
                subventionDiscountInINR: discountInINR,
                netSettlementInINR: netSettlementInINR,
                isNoCostEmi: true,
              }
            : {}),
        },
      });
    }

    // 5. Run Idempotent Fulfillment Pipeline (Sheet, Courier, Tax Invoice + Email, WhatsApp, SMS)
    const fulfillmentResult = await executeOrderFulfillment(order.id);

    return NextResponse.json({
      success: true,
      orderId: order.id,
      invoiceNumber: fulfillmentResult.invoiceNumber || invoiceNumber,
      paymentId: razorpayPaymentId,
      waybill: fulfillmentResult.waybill || order.fulfillment.waybill || "",
      shipmentId: fulfillmentResult.shipmentId || order.fulfillment.shipmentId || "",
    });
  } catch (err: any) {
    console.error("[Payment Verify] Server error:", err);
    return NextResponse.json(
      { error: err.message || "An unexpected error occurred during verification" },
      { status: 500 }
    );
  }
}
