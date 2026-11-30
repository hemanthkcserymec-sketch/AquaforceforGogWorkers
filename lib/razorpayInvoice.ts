import Razorpay from "razorpay";
import nodemailer from "nodemailer";
import { PromecOrder, orderStore } from "./orderStore";
import { convertOrderToInvoiceDetails } from "./invoiceUtils";
import {
  generateInvoiceEmailHtml,
  generateInvoiceEmailSubject,
} from "./invoiceEmailTemplate";

export interface CreateInvoiceResult {
  success: boolean;
  invoiceId?: string;
  invoiceUrl?: string;
  invoiceEmailSent?: boolean;
  error?: string;
}

export interface CreateInvoiceOptions {
  persist?: boolean;
}

function normalizePhone(phone?: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function sanitizeLine(text: string | undefined, fallback: string, maxLen = 100): string {
  const clean = (text || fallback)
    .replace(/[\r\n\t]+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return (clean || fallback).slice(0, maxLen);
}

export async function sendDirectTaxInvoiceEmail(
  order: PromecOrder,
  onlineInvoiceUrl?: string
): Promise<boolean> {
  const recipientEmail = order.customer?.email?.trim();
  if (!recipientEmail || !recipientEmail.includes("@")) {
    return false;
  }

  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");
  if (!smtpUser || !smtpPass) {
    console.warn("[Invoice Email] SMTP credentials missing; cannot send tax invoice email.");
    return false;
  }

  try {
    const invoiceDetails = convertOrderToInvoiceDetails(order);
    if (onlineInvoiceUrl) {
      invoiceDetails.onlineInvoiceUrl = onlineInvoiceUrl;
    }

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

    await transporter.sendMail({
      from: `"AMEC PROMEC India" <${smtpUser}>`,
      to: recipientEmail,
      subject: generateInvoiceEmailSubject(invoiceDetails),
      html: generateInvoiceEmailHtml(invoiceDetails),
    });

    console.log(
      `[Invoice Email] Sent Tax Invoice ${invoiceDetails.invoiceNumber} to ${recipientEmail}`
    );
    return true;
  } catch (err: any) {
    console.error("[Invoice Email] Failed to send Tax Invoice email:", err?.message || err);
    return false;
  }
}

/**
 * Creates & issues a full-amount Razorpay GST Invoice (independent of partial COD advance),
 * and ALWAYS dispatches the branded HTML Tax Invoice email directly to the customer via SMTP.
 */
export async function createAndIssueRazorpayInvoice(
  order: PromecOrder,
  paymentId?: string,
  options: CreateInvoiceOptions = {}
): Promise<CreateInvoiceResult> {
  const persist = options.persist !== false;
  const invoiceDetails = convertOrderToInvoiceDetails(order);
  const invoiceNumber = invoiceDetails.invoiceNumber;
  const payId = paymentId || order.payment?.razorpayPaymentId;

  let invoiceId = order.payment?.razorpayInvoiceId;
  let invoiceUrl = order.payment?.razorpayInvoiceUrl || order.payment?.invoiceUrl;
  let rzpError: string | undefined;

  // 1. Create / Issue Razorpay Invoice if not already created
  const key_id = (
    process.env.RAZORPAY_KEY_ID ||
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ||
    ""
  ).trim();
  const key_secret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

  if (!invoiceId && key_id && key_secret && (payId || order.payment?.status === "captured")) {
    try {
      const razorpay = new Razorpay({ key_id, key_secret });
      const formattedPhone = normalizePhone(order.customer?.phone);
      const cleanStreet = sanitizeLine(order.customer?.shippingAddress, "Doorstep Address", 100);
      const cleanPincode = (order.customer?.pincode || "440016").replace(/\D/g, "").slice(0, 6) || "440016";
      const rawGstin = order.customer?.gstNumber?.trim().toUpperCase() || "";
      const cleanGstin = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(rawGstin)
        ? rawGstin
        : undefined;

      const customerPayload: Record<string, any> = {
        name: sanitizeLine(order.customer?.fullName, "Customer", 60),
        ...(order.customer?.email?.trim() ? { email: order.customer.email.trim() } : {}),
        ...(formattedPhone ? { contact: formattedPhone } : {}),
        ...(cleanGstin ? { gstin: cleanGstin } : {}),
        billing_address: {
          line1: cleanStreet,
          city: sanitizeLine(order.customer?.city, "City", 50),
          state: sanitizeLine(order.customer?.state, "Maharashtra", 50),
          zipcode: cleanPincode,
          country: "in",
        },
        shipping_address: {
          line1: cleanStreet,
          city: sanitizeLine(order.customer?.city, "City", 50),
          state: sanitizeLine(order.customer?.state, "Maharashtra", 50),
          zipcode: cleanPincode,
          country: "in",
        },
      };

      // Bill the FULL invoice value (finalTotalInINR), even on 10% COD Advance orders
      const lineItemsGst: Record<string, any>[] = invoiceDetails.items.map((item) => {
        const totalPaise = Math.max(100, Math.round(item.total * 100));
        const exactPerUnit = totalPaise % item.qty === 0;
        return {
          name: exactPerUnit ? item.name.slice(0, 80) : `${item.name.slice(0, 68)} (Qty ${item.qty})`,
          description: item.description.slice(0, 120),
          amount: exactPerUnit ? Math.round(totalPaise / item.qty) : totalPaise,
          currency: "INR",
          quantity: exactPerUnit ? item.qty : 1,
          ...(item.hsnSac === "996812"
            ? { sac_code: "996812" }
            : { hsn_code: item.hsnSac || "8424" }),
          tax_rate: 1800,
          tax_inclusive: true,
        };
      });

      const basePayload: Record<string, any> = {
        type: "invoice",
        description: `PROMEC Aquaforce Commercial Order ${invoiceNumber}`,
        currency: "INR",
        invoice_number: invoiceNumber,
        partial_payment: order.payment?.method === "COD_ADVANCE",
        customer: customerPayload,
        line_items: lineItemsGst,
        sms_notify: 0,
        email_notify: 0,
        notes: {
          orderId: order.id,
          invoiceNumber,
          paymentId: payId || "",
          customerType: "commercial",
          paymentMethod: order.payment?.method || "",
          ...(cleanGstin ? { gstNumber: cleanGstin } : {}),
        },
      };

      let invoice: any;
      try {
        invoice = await (razorpay.invoices as any).create(basePayload);
      } catch (err1: any) {
        const msg1 = err1?.error?.description || err1?.message || "";
        console.warn(`[Razorpay Invoice] Primary create failed (${msg1}), trying safe fallback...`);

        const strippedGstItems: Record<string, any>[] = lineItemsGst.map(
          ({ hsn_code: _h, sac_code: _s, tax_rate: _t, tax_inclusive: _ti, ...rest }) => rest
        );
        const fallbackPayload: Record<string, any> = {
          ...basePayload,
          line_items: msg1.toLowerCase().includes("tax") || msg1.toLowerCase().includes("hsn") ? strippedGstItems : lineItemsGst,
        };
        if (msg1.toLowerCase().includes("invoice_number") || msg1.toLowerCase().includes("already")) {
          delete fallbackPayload.invoice_number;
        }
        if (msg1.toLowerCase().includes("gstin") && fallbackPayload.customer?.gstin) {
          fallbackPayload.customer = { ...fallbackPayload.customer };
          delete fallbackPayload.customer.gstin;
        }
        try {
          invoice = await (razorpay.invoices as any).create(fallbackPayload);
        } catch (err2: any) {
          const minimalPayload: Record<string, any> = {
            ...fallbackPayload,
            line_items: strippedGstItems,
          };
          delete minimalPayload.invoice_number;
          invoice = await (razorpay.invoices as any).create(minimalPayload);
        }
      }

      if (invoice?.id) {
        invoiceId = invoice.id;
        invoiceUrl = invoice.short_url || `https://rzp.io/i/${invoice.id}`;

        if (invoice.status === "draft") {
          try {
            const issued: any = await (razorpay.invoices as any).issue(invoice.id);
            invoiceUrl = issued?.short_url || invoiceUrl;
          } catch (issueErr: any) {
            console.warn("[Razorpay Invoice] Issue warning:", issueErr?.message || issueErr);
          }
        }
      }
    } catch (err: any) {
      rzpError = err?.error?.description || err?.message || "Razorpay invoice API error";
      console.error("[Razorpay Invoice] Razorpay creation error:", rzpError);
    }
  } else if (!key_id || !key_secret) {
    rzpError = "Razorpay credentials not configured";
  }

  // 2. Always send Direct HTML Tax Invoice Email if not already sent
  let invoiceEmailSent = Boolean(order.fulfillment?.invoiceEmailSent);
  if (!invoiceEmailSent && order.customer?.email) {
    invoiceEmailSent = await sendDirectTaxInvoiceEmail(order, invoiceUrl);
  }

  // 3. Persist when called outside fulfillment orchestrator (e.g. on-demand invoice route)
  if (persist && (invoiceId || invoiceEmailSent)) {
    try {
      const latestOrder = (await orderStore.getOrderById(order.id)) || order;
      await orderStore.updateOrder(order.id, {
        invoiceNumber,
        payment: {
          ...latestOrder.payment,
          invoiceNumber,
          ...(invoiceId ? { razorpayInvoiceId: invoiceId } : {}),
          ...(invoiceUrl
            ? { razorpayInvoiceUrl: invoiceUrl, invoiceUrl }
            : {}),
        },
        fulfillment: {
          ...latestOrder.fulfillment,
          invoiceEmailSent: invoiceEmailSent || latestOrder.fulfillment?.invoiceEmailSent,
          invoiceGenerated: Boolean(invoiceId) || latestOrder.fulfillment?.invoiceGenerated,
        },
      });
    } catch (persistErr: any) {
      console.warn("[Razorpay Invoice] Persist warning:", persistErr?.message || persistErr);
    }
  }

  return {
    success: Boolean(invoiceId || invoiceEmailSent),
    invoiceId,
    invoiceUrl,
    invoiceEmailSent,
    error: rzpError,
  };
}
