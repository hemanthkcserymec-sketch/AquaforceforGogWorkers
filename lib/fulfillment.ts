import { orderStore } from "./orderStore";
import { createDelhiveryShipment } from "./delhivery";
import { createShiprocketShipment } from "./shiprocket";
import { createAndIssueRazorpayInvoice } from "./razorpayInvoice";
import { ensureOrderInvoiceNumber } from "./orderSequence";
import { formatINR } from "./invoiceUtils";
import nodemailer from "nodemailer";

export interface FulfillmentResult {
  success: boolean;
  skipped?: boolean;
  invoiceNumber?: string;
  waybill?: string;
  shipmentId?: string;
  courier?: string;
  googleSheetSynced?: boolean;
  invoiceEmailSent?: boolean;
  error?: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function sendConfirmationEmailHtml(params: {
  to: string;
  customerName: string;
  orderId: string;
  displayOrderId: string;
  productName: string;
  color: string;
  quantity: number;
  grandTotal: number;
  advanceAmount: number;
  codBalance: number;
  isCod: boolean;
  address: string;
  waybill?: string;
  invoiceUrl?: string;
}): Promise<boolean> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");
  if (!smtpUser || !smtpPass || !params.to || !params.to.includes("@")) {
    return false;
  }

  try {
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: smtpPort,
      secure: smtpPort === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: { user: smtpUser, pass: smtpPass },
    });

    const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || "https://amecmobility.in").replace(/\/+$/, "");
    const webInvoiceLink = `${siteBase}/aquaforceforgigworkers/invoices/${encodeURIComponent(
      params.displayOrderId
    )}?orderId=${encodeURIComponent(params.orderId)}`;

    const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
    <tr>
      <td style="background:#0f172a;padding:20px 24px;color:#ffffff;">
        <div style="font-size:12px;color:#38bdf8;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">PROMEC AQUAFORCE COMMERCIAL</div>
        <h2 style="margin:6px 0 0 0;font-size:20px;color:#ffffff;">Order Confirmed — ${params.displayOrderId}</h2>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;font-size:14px;line-height:1.6;">
        <p style="margin-top:0;">Dear <strong>${params.customerName}</strong>,</p>
        <p>Thank you for your order with <strong>AMEC Mobility Private Limited (PROMEC)</strong>. Your order is confirmed and queued for dispatch.</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin:16px 0;font-size:13px;">
          <div><strong>Invoice / Order ID:</strong> ${params.displayOrderId}</div>
          <div><strong>Product:</strong> ${params.productName} (${params.color}) &times; ${params.quantity}</div>
          <div><strong>Order Total:</strong> ${formatINR(params.grandTotal)}</div>
          <div><strong>Paid Online:</strong> ${formatINR(params.advanceAmount)}</div>
          ${
            params.isCod
              ? `<div style="color:#b45309;"><strong>COD Balance Payable on Delivery:</strong> ${formatINR(params.codBalance)}</div>`
              : ""
          }
          <div><strong>Waybill / Tracking:</strong> ${params.waybill || "Generating shortly"}</div>
          <div><strong>Delivery Address:</strong> ${params.address}</div>
        </div>
        <p style="margin-bottom:18px;">A detailed GST Tax Invoice email has also been sent separately for your commercial/accounting records.</p>
        <a href="${webInvoiceLink}" target="_blank" style="display:inline-block;padding:11px 18px;background:#0891b2;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:700;font-size:13px;">
          View / Download Tax Invoice
        </a>
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;padding:14px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        Helpline: +91 7387588963 | Email: promec.india@gmail.com
      </td>
    </tr>
  </table>
</body>
</html>`;

    await transporter.sendMail({
      from: `"Promec India" <${smtpUser}>`,
      to: params.to,
      subject: `Order Confirmed: ${params.productName} [${params.displayOrderId}]`,
      html,
      text: `Dear ${params.customerName}, your order ${params.displayOrderId} for ${params.productName} (${formatINR(params.grandTotal)}) is confirmed. Delivery Address: ${params.address}. Waybill: ${params.waybill || "Processing"}. Invoice: ${webInvoiceLink}`,
    });
    return true;
  } catch (err: any) {
    console.error("[Fulfillment] Confirmation email failed:", err?.message || err);
    return false;
  }
}

const inFlightFulfillments = new Map<string, Promise<FulfillmentResult>>();

export async function executeOrderFulfillment(orderId: string): Promise<FulfillmentResult> {
  const existing = inFlightFulfillments.get(orderId);
  if (existing) {
    return existing;
  }

  const runPromise = executeOrderFulfillmentInternal(orderId).finally(() => {
    inFlightFulfillments.delete(orderId);
  });
  inFlightFulfillments.set(orderId, runPromise);
  return runPromise;
}

async function executeOrderFulfillmentInternal(orderId: string): Promise<FulfillmentResult> {
  // 1. Ensure sequential invoice number is allocated atomically before any downstream logs
  let assignedInvoiceNumber: string | undefined;
  try {
    assignedInvoiceNumber = await ensureOrderInvoiceNumber(orderId);
  } catch (seqErr: any) {
    console.warn("[Fulfillment] Invoice sequence allocation warning:", seqErr?.message || seqErr);
  }

  const order = await orderStore.getOrderById(orderId);
  if (!order) {
    return { success: false, error: `Order ${orderId} not found.` };
  }

  if (order.id !== orderId) {
    const activeByCanonicalId = inFlightFulfillments.get(order.id);
    if (activeByCanonicalId) {
      return activeByCanonicalId;
    }
  }

  const displayOrderId =
    assignedInvoiceNumber ||
    order.invoiceNumber ||
    order.payment?.invoiceNumber ||
    order.id;

  // 2. Idempotency Mutex Lock (allows recovery if sheet or invoice email failed earlier)
  const lockAcquired = await orderStore.claimFulfillmentLock(order.id);
  if (!lockAcquired) {
    console.log(
      `[Fulfillment] Lock already completed/active for ${displayOrderId} (${order.id}).`
    );
    return {
      success: true,
      skipped: true,
      invoiceNumber: displayOrderId,
      waybill: order.fulfillment.waybill,
      shipmentId: order.fulfillment.shipmentId,
      courier: order.fulfillment.courier || "Delhivery",
      googleSheetSynced: order.fulfillment.googleSheetSynced,
      invoiceEmailSent: order.fulfillment.invoiceEmailSent,
    };
  }

  console.log(`[Fulfillment] Executing pipeline for ${displayOrderId} (ref ${order.id})...`);

  try {
  const isCod = order.payment.method === "COD_ADVANCE";
  const primaryItem = order.items[0] || {
    productName: "AquaForce 1400 Cordless High Pressure Washer System",
    color: "Yellow",
    quantity: 1,
  };
  const resolvedProductName =
    !primaryItem.productName || /aquaforce/i.test(primaryItem.productName)
      ? "AquaForce 1400 Cordless High Pressure Washer System"
      : primaryItem.productName;

  const finalTotalInINR = Math.round(order.pricing?.finalTotalInINR || 0);
  const codFeeInINR = Math.round(order.pricing?.codFeeInINR || 0);
  const paidFromPaise = Math.round(
    (order.payment?.amountPaidInPaise || order.payment?.amountRequiredInPaise || 0) / 100
  );
  const advanceAmount = isCod
    ? paidFromPaise > 0
      ? paidFromPaise
      : Math.floor(Math.max(0, finalTotalInINR - codFeeInINR) * 0.1)
    : paidFromPaise > 0
    ? paidFromPaise
    : finalTotalInINR;

  const dueFromPaise = Math.round((order.payment?.amountDueInPaise || 0) / 100);
  const codBalance = isCod
    ? dueFromPaise > 0
      ? dueFromPaise
      : Math.max(0, finalTotalInINR - advanceAmount)
    : 0;

  let courierName = order.fulfillment.courier || "Delhivery";
  let resolvedWaybill = order.fulfillment.waybill || "";
  let resolvedShipmentId = order.fulfillment.shipmentId || "";
  let fulfillmentError = "";
  let googleSheetSuccess = Boolean(order.fulfillment.googleSheetSynced);
  let emailSuccess = Boolean(order.fulfillment.emailSent);
  let invoiceEmailSent = Boolean(order.fulfillment.invoiceEmailSent);
  let whatsappSuccess = Boolean(order.fulfillment.whatsappSent);
  let smsSuccess = Boolean(order.fulfillment.smsSent);
  let razorpayInvoiceId = order.payment?.razorpayInvoiceId;
  let razorpayInvoiceUrl = order.payment?.razorpayInvoiceUrl || order.payment?.invoiceUrl;

  const orderForDownstream = {
    ...order,
    invoiceNumber: displayOrderId,
    payment: {
      ...order.payment,
      invoiceNumber: displayOrderId,
    },
  };

  // Channel A: Courier (Delhivery -> Shiprocket fallback) -> Google Sheet
  const logisticsAndSheetTask = async () => {
    if (!resolvedWaybill) {
      const canCreateCourier = await orderStore.claimDelhiveryLock(order.id);
      if (!canCreateCourier) {
        console.log(
          `[Fulfillment] Courier creation already claimed/completed for ${displayOrderId}.`
        );
        const refreshed = await orderStore.getOrderById(order.id);
        resolvedWaybill = refreshed?.fulfillment?.waybill || "";
        resolvedShipmentId = refreshed?.fulfillment?.shipmentId || resolvedWaybill;
        courierName = refreshed?.fulfillment?.courier || courierName;
      } else {
        try {
          try {
            const delhiveryResult = await withTimeout(
              createDelhiveryShipment({
                orderId: displayOrderId,
                fullName: order.customer.fullName,
                email: order.customer.email,
                phone: order.customer.phone,
                altPhone: order.customer.altPhone,
                deliveryAddress: order.customer.shippingAddress,
                city: order.customer.city,
                state: order.customer.state,
                pincode: order.customer.pincode,
                product: `${resolvedProductName} (${primaryItem.color || "Yellow"})`,
                quantity: primaryItem.quantity,
                amount: finalTotalInINR,
                paymentMode: isCod ? "COD" : "Pre-paid",
                codAmount: codBalance,
                advanceAmount,
              }),
              12000,
              "Delhivery"
            );

            if (delhiveryResult.success && delhiveryResult.waybill) {
              resolvedWaybill = String(delhiveryResult.waybill);
              resolvedShipmentId = String(delhiveryResult.waybill);
              courierName = "Delhivery";
              fulfillmentError = "";
            } else {
              fulfillmentError = delhiveryResult.error || "Delhivery shipment creation failed";
            }
          } catch (err: any) {
            fulfillmentError = err?.message || "Delhivery API call failed";
            console.warn("[Fulfillment] Delhivery note:", fulfillmentError);
          }

          if (!resolvedWaybill && process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD) {
            try {
              const shipResult = await withTimeout(
                createShiprocketShipment({
                  orderId: displayOrderId,
                  fullName: order.customer.fullName,
                  email: order.customer.email,
                  phone: order.customer.phone,
                  altPhone: order.customer.altPhone,
                  deliveryAddress: order.customer.shippingAddress,
                  city: order.customer.city,
                  state: order.customer.state,
                  pincode: order.customer.pincode,
                  product: `${resolvedProductName} (${primaryItem.color || "Yellow"})`,
                  quantity: primaryItem.quantity,
                  amount: finalTotalInINR,
                  paymentMode: isCod ? "COD" : "Pre-paid",
                  codAmount: codBalance,
                  advanceAmount,
                }),
                8000,
                "Shiprocket"
              );

              if (shipResult.success && (shipResult.awbCode || shipResult.shipmentId)) {
                resolvedWaybill = String(shipResult.awbCode || shipResult.shipmentId || "");
                resolvedShipmentId = String(shipResult.shipmentId || "");
                courierName = shipResult.courierName || "Shiprocket";
                fulfillmentError = "";
              } else {
                fulfillmentError = `${fulfillmentError}; Shiprocket: ${shipResult.error || "failed"}`;
              }
            } catch (err: any) {
              fulfillmentError = `${fulfillmentError}; Shiprocket: ${err?.message || "failed"}`;
              console.warn("[Fulfillment] Shiprocket fallback note:", err?.message || err);
            }
          }
        } finally {
          await orderStore
            .markDelhiveryResult(
              order.id,
              Boolean(resolvedWaybill),
              resolvedWaybill
                ? {
                    waybill: resolvedWaybill,
                    shipmentId: resolvedShipmentId,
                    courier: courierName,
                  }
                : undefined
            )
            .catch(() => {});
        }
      }
    }

    const sheetUrl =
      process.env.GOOGLE_SHEET_PURCHASE_URL ||
      process.env.GOOGLE_SHEET_MAIN_URL ||
      process.env.GOOGLE_SHEET_URL ||
      "https://script.google.com/macros/s/AKfycbw3g3cvD8EyWuaSIitndh3saEYpDZwieoyEFM2FJhGVxPcqIBUPobj_dUDkeE52QOV6/exec";

    if (!googleSheetSuccess) {
      const canSyncSheet = await orderStore.claimSheetSyncLock(order.id);
      if (!canSyncSheet) {
        console.log(
          `[Fulfillment] Google Sheet sync already claimed/completed for ${displayOrderId}.`
        );
        const refreshed = await orderStore.getOrderById(order.id);
        googleSheetSuccess = Boolean(refreshed?.fulfillment?.googleSheetSynced);
      } else {
        try {
          const timestamp = new Date().toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "medium",
          });

          const sheetPayload = {
            type: "PURCHASE",
            timestamp,
            orderId: displayOrderId,
            checkoutOrderId: order.id,
            paymentId: order.payment.razorpayPaymentId || "N/A",
            paymentMethod:
              order.payment.method === "COD_ADVANCE"
                ? "10% Cash on Delivery"
                : order.payment.method === "EMI"
                ? "No Cost EMI"
                : "Full Online Payment",
            waybill: resolvedWaybill || "PENDING",
            delhiveryWaybill: courierName === "Delhivery" ? resolvedWaybill || "PENDING" : "",
            shiprocketWaybill: courierName !== "Delhivery" ? resolvedWaybill || "PENDING" : "",
            courier: courierName,
            fullName: order.customer.fullName,
            email: order.customer.email || "N/A",
            phone: order.customer.phone,
            altPhone: order.customer.altPhone || "N/A",
            alternatePhone: order.customer.altPhone || "N/A",
            deliveryAddress: order.customer.shippingAddress,
            city: order.customer.city,
            state: order.customer.state,
            pincode: order.customer.pincode,
            gstNumber: order.customer.gstNumber || "N/A",
            product: `${resolvedProductName} (${primaryItem.color || "Yellow"})`,
            quantity: primaryItem.quantity,
            amount: finalTotalInINR,
            advanceAmount,
            codBalance,
            codFee: codFeeInINR,
            status: isCod ? "10% Advance Paid - COD Balance Pending" : "Paid & Confirmed",
          };

          const sheetRes = await fetch(sheetUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(sheetPayload),
            redirect: "follow",
            signal: AbortSignal.timeout(10000),
          });

          const rawText = await sheetRes.text().catch(() => "");
          let parsed: any = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : null;
          } catch {
            parsed = null;
          }

          if (sheetRes.ok && parsed?.success !== false) {
            googleSheetSuccess = true;
            await orderStore.markSheetSyncResult(order.id, true, {
              waybill: resolvedWaybill,
              shipmentId: resolvedShipmentId,
              courier: courierName,
            });
            console.log(`[Fulfillment] Google Sheet logged for ${displayOrderId}`);
          } else {
            await orderStore.markSheetSyncResult(order.id, false);
            console.error("[Fulfillment] Google Sheet non-success response:", sheetRes.status, rawText);
          }
        } catch (sheetErr: any) {
          await orderStore.markSheetSyncResult(order.id, false).catch(() => {});
          console.error("[Fulfillment] Google Sheet sync failed:", sheetErr?.message || sheetErr);
        }
      }
    } else if (resolvedWaybill && resolvedWaybill !== order.fulfillment.waybill) {
      try {
        await fetch(sheetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "UPDATE_WAYBILL",
            orderId: displayOrderId,
            checkoutOrderId: order.id,
            waybill: resolvedWaybill,
            delhiveryWaybill: courierName === "Delhivery" ? resolvedWaybill : "",
            shiprocketWaybill: courierName !== "Delhivery" ? resolvedWaybill : "",
            courier: courierName,
            timestamp: new Date().toISOString(),
          }),
          redirect: "follow",
          signal: AbortSignal.timeout(8000),
        });
      } catch (sheetErr: any) {
        console.warn("[Fulfillment] Google Sheet waybill update warning:", sheetErr?.message || sheetErr);
      }
    }
  };

  // Channel B: Razorpay Official Invoice + Direct HTML Tax Invoice Email
  const invoiceTask = async () => {
    if (razorpayInvoiceId && invoiceEmailSent) return;
    const canRunInvoice = await orderStore.claimChannelLock(order.id, "INVOICE");
    if (!canRunInvoice) {
      const refreshed = await orderStore.getOrderById(order.id);
      if (refreshed?.payment?.razorpayInvoiceId) razorpayInvoiceId = refreshed.payment.razorpayInvoiceId;
      if (refreshed?.payment?.razorpayInvoiceUrl || refreshed?.payment?.invoiceUrl) {
        razorpayInvoiceUrl = refreshed.payment.razorpayInvoiceUrl || refreshed.payment.invoiceUrl;
      }
      if (refreshed?.fulfillment?.invoiceEmailSent) invoiceEmailSent = true;
      return;
    }
    let channelDone = false;
    try {
      const invRes = await withTimeout(
        createAndIssueRazorpayInvoice(orderForDownstream, order.payment.razorpayPaymentId, {
          persist: false,
        }),
        20000,
        "Invoice & Tax Email"
      );
      if (invRes.invoiceId) razorpayInvoiceId = invRes.invoiceId;
      if (invRes.invoiceUrl) razorpayInvoiceUrl = invRes.invoiceUrl;
      if (invRes.invoiceEmailSent) invoiceEmailSent = true;
      const needsEmail = Boolean(order.customer?.email?.includes("@"));
      channelDone = Boolean(razorpayInvoiceId) && (!needsEmail || invoiceEmailSent);
    } catch (err: any) {
      console.warn("[Fulfillment] Invoice task warning:", err?.message || err);
    } finally {
      await orderStore.markChannelResult(order.id, "INVOICE", channelDone).catch(() => {});
    }
  };

  // Channel C: AiSensy WhatsApp
  const whatsappTask = async () => {
    if (whatsappSuccess) return;
    const aisensyApiKey = process.env.AISENSY_API_KEY;
    const aisensyCampaign = process.env.AISENSY_CAMPAIGN_NAME || "order_confirmation_2";
    if (!aisensyApiKey || !order.customer.phone) return;

    const canSendWa = await orderStore.claimChannelLock(order.id, "WHATSAPP");
    if (!canSendWa) {
      const refreshed = await orderStore.getOrderById(order.id);
      whatsappSuccess = Boolean(refreshed?.fulfillment?.whatsappSent);
      return;
    }

    try {
      const cleanPhone = order.customer.phone.replace(/\D/g, "");
      const destination = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
      const deliveryDate = new Date();
      deliveryDate.setDate(deliveryDate.getDate() + 5);
      const estimatedDelivery = deliveryDate.toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
      });

      const sanitizeWhatsAppParam = (val: any, fallback = "-"): string => {
        if (val === undefined || val === null) return fallback;
        const str = String(val)
          .replace(/[\r\n\t]+/g, ", ")
          .replace(/,\s*,+/g, ", ")
          .replace(/\s{2,}/g, " ")
          .trim();
        return str.length > 0 ? str : fallback;
      };

      const fullAddress = sanitizeWhatsAppParam(
        `${order.customer.shippingAddress}, ${order.customer.city}, ${order.customer.state} - ${order.customer.pincode}`
      );

      const bannerUrl =
        process.env.WHATSAPP_BANNER_IMAGE_URL ||
        "https://promectools.in/aquaforceforgigworkers/images/order-confirmation-banner.png";

      const waRes = await fetch("https://backend.aisensy.com/campaign/t1/api/v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          apiKey: aisensyApiKey,
          campaignName: aisensyCampaign,
          destination,
          userName: sanitizeWhatsAppParam(order.customer.fullName, "Customer"),
          templateParams: [
            sanitizeWhatsAppParam(order.customer.fullName, "Customer"),
            sanitizeWhatsAppParam(`${resolvedProductName} (${primaryItem.color || "Yellow"})`, "AquaForce 1400"),
            sanitizeWhatsAppParam(String(primaryItem.quantity), "1"),
            sanitizeWhatsAppParam(displayOrderId, "-"),
            fullAddress,
            sanitizeWhatsAppParam(estimatedDelivery, "5-7 business days"),
          ],
          media: {
            url: bannerUrl,
            filename: "Promec Tools WhatsApp Template Image.png",
          },
        }),
      });
      if (waRes.ok) {
        whatsappSuccess = true;
      } else {
        const errBody = await waRes.text().catch(() => "");
        console.error("[Fulfillment] AiSensy WhatsApp non-OK:", waRes.status, errBody);
      }
    } catch (waErr: any) {
      console.error("[Fulfillment] AiSensy WhatsApp failed:", waErr?.message || waErr);
    } finally {
      await orderStore.markChannelResult(order.id, "WHATSAPP", whatsappSuccess).catch(() => {});
    }
  };

  // Channel D: YourBulkSMS
  const smsTask = async () => {
    if (smsSuccess) return;
    const smsAuthKey = process.env.YOURBULKSMS_AUTH_KEY;
    if (!smsAuthKey || !order.customer.phone) return;

    const canSendSms = await orderStore.claimChannelLock(order.id, "SMS");
    if (!canSendSms) {
      const refreshed = await orderStore.getOrderById(order.id);
      smsSuccess = Boolean(refreshed?.fulfillment?.smsSent);
      return;
    }

    try {
      let cleanPhone = order.customer.phone.replace(/\D/g, "");
      if (cleanPhone.length === 10) cleanPhone = `91${cleanPhone}`;
      const senderId = process.env.YOURBULKSMS_SENDER_ID || "PROMCC";
      const route = process.env.YOURBULKSMS_ROUTE || "2";
      const templateId = process.env.YOURBULKSMS_TEMPLATE_ID || "";
      const formattedAmount = finalTotalInINR.toLocaleString("en-IN");

      const message = `Dear ${order.customer.fullName}, your order #${displayOrderId} for ${resolvedProductName} (Rs.${formattedAmount}) has been confirmed! Thank you for choosing Promec India.`;

      const smsUrl = new URL("http://control.yourbulksms.com/api/sendhttp.php");
      smsUrl.searchParams.append("authkey", smsAuthKey);
      smsUrl.searchParams.append("mobiles", cleanPhone);
      smsUrl.searchParams.append("message", message);
      smsUrl.searchParams.append("sender", senderId);
      smsUrl.searchParams.append("route", route);
      smsUrl.searchParams.append("country", "91");
      if (templateId) smsUrl.searchParams.append("DLT_TE_ID", templateId);

      const smsRes = await fetch(smsUrl.toString(), {
        method: "GET",
        signal: AbortSignal.timeout(8000),
      });
      if (smsRes.ok) smsSuccess = true;
    } catch (smsErr: any) {
      console.error("[Fulfillment] SMS sending failed:", smsErr?.message || smsErr);
    } finally {
      await orderStore.markChannelResult(order.id, "SMS", smsSuccess).catch(() => {});
    }
  };

  // Stage 1: Automated Order Confirmation (WhatsApp + SMS + Confirmation Email) & GST Tax Invoice Email
  await Promise.allSettled([
    whatsappTask(),
    smsTask(),
    invoiceTask(),
  ]);

  if (!emailSuccess && order.customer.email) {
    const canSendConfEmail = await orderStore.claimChannelLock(order.id, "CONF_EMAIL");
    if (!canSendConfEmail) {
      const refreshed = await orderStore.getOrderById(order.id);
      emailSuccess = Boolean(refreshed?.fulfillment?.emailSent);
    } else {
      try {
        emailSuccess = await sendConfirmationEmailHtml({
          to: order.customer.email,
          customerName: order.customer.fullName,
          orderId: order.id,
          displayOrderId,
          productName: resolvedProductName,
          color: primaryItem.color,
          quantity: primaryItem.quantity,
          grandTotal: finalTotalInINR,
          advanceAmount,
          codBalance,
          isCod,
          address: `${order.customer.shippingAddress}, ${order.customer.city}, ${order.customer.state} - ${order.customer.pincode}`,
          waybill: resolvedWaybill,
          invoiceUrl: razorpayInvoiceUrl,
        });
      } finally {
        await orderStore.markChannelResult(order.id, "CONF_EMAIL", emailSuccess).catch(() => {});
      }
    }
  }

  // Stage 2: Automated Order Creation on Delhivery (with Shiprocket fallback) & Google Sheet Sync
  await logisticsAndSheetTask();

  // Persist invoice & fulfillment fields cleanly onto order
  const latestOrder = (await orderStore.getOrderById(order.id)) || order;
  await orderStore.updateOrder(order.id, {
    invoiceNumber: displayOrderId,
    payment: {
      ...latestOrder.payment,
      invoiceNumber: displayOrderId,
      ...(razorpayInvoiceId ? { razorpayInvoiceId } : {}),
      ...(razorpayInvoiceUrl
        ? { razorpayInvoiceUrl, invoiceUrl: razorpayInvoiceUrl }
        : {}),
    },
  });

  const finalWaybill = resolvedWaybill || latestOrder.fulfillment?.waybill || "";
  const finalFulfillmentStatus = finalWaybill ? "completed" : "failed";

  await orderStore.completeFulfillment(order.id, {
    status: finalFulfillmentStatus,
    waybill: finalWaybill || undefined,
    shipmentId: resolvedShipmentId || latestOrder.fulfillment?.shipmentId,
    courier: courierName || latestOrder.fulfillment?.courier,
    googleSheetSynced: googleSheetSuccess || Boolean(latestOrder.fulfillment?.googleSheetSynced),
    emailSent: emailSuccess || Boolean(latestOrder.fulfillment?.emailSent),
    invoiceEmailSent: invoiceEmailSent || Boolean(latestOrder.fulfillment?.invoiceEmailSent),
    whatsappSent: whatsappSuccess || Boolean(latestOrder.fulfillment?.whatsappSent),
    smsSent: smsSuccess || Boolean(latestOrder.fulfillment?.smsSent),
    invoiceGenerated:
      Boolean(razorpayInvoiceId) || Boolean(latestOrder.fulfillment?.invoiceGenerated),
    error: finalWaybill ? undefined : fulfillmentError || "Delhivery shipment not created",
  });

  console.log(
    `[Fulfillment] Pipeline finished for ${displayOrderId}: status=${finalFulfillmentStatus}, whatsapp=${whatsappSuccess}, confEmail=${emailSuccess}, taxEmail=${invoiceEmailSent}, sheet=${googleSheetSuccess}, waybill=${finalWaybill || "None"}`
  );

  return {
    success: true,
    invoiceNumber: displayOrderId,
    waybill: finalWaybill,
    shipmentId: resolvedShipmentId,
    courier: courierName,
    googleSheetSynced: googleSheetSuccess || Boolean(latestOrder.fulfillment?.googleSheetSynced),
    invoiceEmailSent,
    error: finalWaybill ? undefined : fulfillmentError || undefined,
  };
  } catch (err: any) {
    await orderStore
      .failFulfillment(order.id, err?.message || "Unexpected fulfillment error")
      .catch(() => {});
    throw err;
  }
}
