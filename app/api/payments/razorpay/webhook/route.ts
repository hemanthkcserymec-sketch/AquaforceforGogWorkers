import { NextResponse } from "next/server";
import crypto from "crypto";
import { orderStore, PromecOrder } from "@/lib/orderStore";
import { executeOrderFulfillment } from "@/lib/fulfillment";
import { ensureOrderInvoiceNumber } from "@/lib/orderSequence";
import { calculateOrderPricing } from "@/lib/pricing";
import Razorpay from "razorpay";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    // Rule: Webhook secret must be separate and explicit (no fallback to RAZORPAY_KEY_SECRET)
    if (!webhookSecret) {
      console.error(
        "[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured on server."
      );
      return NextResponse.json(
        { error: "Webhook secret is not configured on server" },
        { status: 500 }
      );
    }

    const signature = req.headers.get("x-razorpay-signature");
    if (!signature) {
      return NextResponse.json(
        { error: "Missing x-razorpay-signature header" },
        { status: 400 }
      );
    }

    const rawBody = await req.text();

    // Verify webhook signature with dedicated webhook secret
    const expectedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    const isValid =
      expectedSignature.length === signature.length &&
      crypto.timingSafeEqual(
        Buffer.from(expectedSignature, "utf-8"),
        Buffer.from(signature, "utf-8")
      );

    if (!isValid) {
      console.error("[Razorpay Webhook] Webhook signature verification failed.");
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 400 }
      );
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const event = payload.event;
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    const headerEventId = req.headers.get("x-razorpay-event-id")?.trim();
    const entityId =
      paymentEntity?.id || orderEntity?.id || refundEntity?.id || String(Date.now());
    const eventId =
      event === "payment.captured" || event === "order.paid"
        ? `capture:${paymentEntity?.id || orderEntity?.id || headerEventId || Date.now()}`
        : headerEventId || payload.event_id || `${event}:${entityId}`;
    console.log(`[Razorpay Webhook] Received event '${event}' (${eventId})`);

    const rzpOrderId = paymentEntity?.order_id || orderEntity?.id;
    let order = rzpOrderId ? await orderStore.getOrderByRazorpayOrderId(rzpOrderId) : null;

    if (!order && paymentEntity?.notes?.promecOrderId) {
      order = await orderStore.getOrderById(paymentEntity.notes.promecOrderId);
    }
    if (!order && paymentEntity?.notes?.razorpayOrderId) {
      order = await orderStore.getOrderByRazorpayOrderId(paymentEntity.notes.razorpayOrderId);
    }

    if (!order && rzpOrderId) {
      try {
        const key_id = (
          process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || ""
        ).trim();
        const key_secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
        if (key_id && key_secret) {
          const razorpay = new Razorpay({ key_id, key_secret });
          const fetchedOrder: any = await razorpay.orders.fetch(rzpOrderId).catch(() => null);
          const notes = fetchedOrder?.notes || paymentEntity?.notes || {};
          const recoveredId =
            notes.promecOrderId || notes.orderId || `PROMEC-REC-${Date.now()}`;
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
          const reqPaise = Number(fetchedOrder?.amount || paymentEntity?.amount || pricing.amountRequiredInPaise);

          order = await orderStore.createOrder({
            id: recoveredId,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            orderStatus: "pending_payment",
            customer: {
              fullName: notes.customerName || "Customer",
              phone: notes.customerPhone || paymentEntity?.contact || "",
              email: notes.customerEmail || paymentEntity?.email || "",
              altPhone: notes.customerAltPhone || undefined,
              gstNumber: notes.customerGst || undefined,
              shippingAddress: rawAddr[0] || "Address on file",
              city: rawAddr[1] || "",
              state: rawAddr[2] || "Maharashtra",
              pincode: rawAddr[3] || "440016",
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
              razorpayOrderId: rzpOrderId,
              amountRequiredInPaise: reqPaise,
              amountPaidInPaise: 0,
              amountDueInPaise: method === "COD_ADVANCE" ? Math.max(0, totalInINR * 100 - reqPaise) : 0,
            },
            fulfillment: { status: "pending" },
            processedWebhookEvents: [],
          });
        }
      } catch (recErr: any) {
        console.warn("[Razorpay Webhook] Auto-recovery error:", recErr?.message || recErr);
      }
    }

    if (!order) {
      console.warn(`[Razorpay Webhook] Order with Razorpay ID ${rzpOrderId || "unknown"} not found.`);
      return NextResponse.json({ status: "ok" });
    }

    // Idempotency: skip if this webhook event was already recorded for this order
    const isNewEvent = await orderStore.recordWebhookEvent(order.id, eventId);
    if (!isNewEvent) {
      console.log(`[Razorpay Webhook] Event ${eventId} already processed. Skipping duplicate.`);
      return NextResponse.json({ status: "ok", message: "Duplicate event acknowledged" });
    }

    // Process event types
    switch (event) {
      case "payment.captured":
      case "order.paid": {
        const paymentAmount = paymentEntity?.amount;
        if (paymentAmount && Number(paymentAmount) < order.payment.amountRequiredInPaise) {
          console.warn(
            `[Razorpay Webhook] Received payment amount (${paymentAmount}) less than required (${order.payment.amountRequiredInPaise}). Underpayment flagged.`
          );
          return NextResponse.json({ status: "ok", message: "Underpayment flagged" });
        }

        const payId = paymentEntity?.id || order.payment.razorpayPaymentId;
        const method = paymentEntity?.method?.toUpperCase();

        // Extract subvention discount and net settlement if No-Cost EMI offer was applied
        const discountInPaise = Number(paymentEntity?.discount || 0);
        const discountInINR = Math.round(discountInPaise / 100);
        const grossAmountInINR = Math.round(order.payment.amountRequiredInPaise / 100);
        const netSettlementInINR = grossAmountInINR - discountInINR;

        const invoiceNumber = await ensureOrderInvoiceNumber(order.id);

        if (order.orderStatus !== "confirmed" || order.payment.status !== "captured") {
          await orderStore.updateOrder(order.id, {
            invoiceNumber,
            orderStatus: "confirmed",
            payment: {
              ...order.payment,
              invoiceNumber,
              status: "captured",
              mode: method || order.payment.mode,
              razorpayPaymentId: payId,
              amountPaidInPaise: order.payment.amountRequiredInPaise,
              capturedAt: order.payment.capturedAt || new Date().toISOString(),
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

        // Trigger fulfillment idempotently (handles GST Tax Invoice + Email + Sheet + Courier)
        await executeOrderFulfillment(order.id);
        break;
      }

      case "payment.failed": {
        const failureReason =
          paymentEntity?.error_description ||
          paymentEntity?.error_reason ||
          "Payment failed";

        await orderStore.updateOrder(order.id, {
          payment: {
            ...order.payment,
            status: "failed",
            failureReason,
          },
        });
        break;
      }

      case "refund.processed": {
        const refundAmount = refundEntity?.amount || 0;
        await orderStore.updateOrder(order.id, {
          orderStatus: "refunded",
          payment: {
            ...order.payment,
            status: "refunded",
          },
          fulfillment: {
            ...order.fulfillment,
            status: "cancelled",
          },
          refund: {
            refundId: refundEntity?.id || `rfnd_${Date.now()}`,
            amountInPaise: refundAmount,
            status: "processed",
            refundedAt: new Date().toISOString(),
            reason: refundEntity?.notes?.reason || "Admin refund",
          },
        });
        break;
      }

      default:
        console.log(`[Razorpay Webhook] Unhandled event '${event}' acknowledged.`);
    }

    return NextResponse.json({ status: "ok" });
  } catch (err: any) {
    console.error("[Razorpay Webhook] Error processing webhook:", err);
    return NextResponse.json(
      { error: err.message || "Failed to process webhook" },
      { status: 500 }
    );
  }
}
