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

      // Bill the FULL invoice value (finalTotalInINR), with explicit Taxable Value + CGST/SGST or IGST lines
      // (Razorpay Invoices API creates non-GST entities that ignore tax_rate/tax_inclusive on hosted PDFs)
      const grandTotalPaise = Math.max(100, Math.round(invoiceDetails.grandTotal * 100));
      let allocatedTotalPaise = 0;
      let sumTaxablePaise = 0;
      const lineItemsGst: Record<string, any>[] = [];

      invoiceDetails.items.forEach((item, idx) => {
        const isLast = idx === invoiceDetails.items.length - 1;
        const lineTotalPaise = isLast
          ? Math.max(100, grandTotalPaise - allocatedTotalPaise)
          : Math.max(100, Math.round(item.total * 100));
        allocatedTotalPaise += lineTotalPaise;

        const taxablePaise = Math.max(1, Math.min(lineTotalPaise, Math.round(lineTotalPaise / 1.18)));
        sumTaxablePaise += taxablePaise;

        const exactPerUnit = taxablePaise % item.qty === 0;
        lineItemsGst.push({
          name: exactPerUnit ? item.name.slice(0, 80) : `${item.name.slice(0, 68)} (Qty ${item.qty})`,
          description: `${item.description.slice(0, 200)} | Taxable Value (Excl. 18% GST)`,
          amount: exactPerUnit ? Math.round(taxablePaise / item.qty) : taxablePaise,
          currency: "INR",
          quantity: exactPerUnit ? item.qty : 1,
          ...(item.hsnSac === "996812"
            ? { sac_code: "996812" }
            : { hsn_code: item.hsnSac || "8424" }),
        });
      });

      const totalGstPaise = Math.max(0, grandTotalPaise - sumTaxablePaise);
      if (totalGstPaise > 0) {
        if (invoiceDetails.isIntraState) {
          const cgstPaise = Math.round(totalGstPaise / 2);
          const sgstPaise = totalGstPaise - cgstPaise;
          if (cgstPaise > 0) {
            lineItemsGst.push({
              name: "OUTPUT CGST @ 9%",
              description: `Central GST @ 9% on Taxable Value (${invoiceDetails.placeOfSupply})`,
              amount: cgstPaise,
              currency: "INR",
              quantity: 1,
            });
          }
          if (sgstPaise > 0) {
            lineItemsGst.push({
              name: "OUTPUT SGST @ 9%",
              description: `State GST @ 9% on Taxable Value (${invoiceDetails.placeOfSupply})`,
              amount: sgstPaise,
              currency: "INR",
              quantity: 1,
            });
          }
        } else {
          lineItemsGst.push({
            name: "OUTPUT IGST @ 18%",
            description: `Integrated GST @ 18% on Taxable Value (${invoiceDetails.placeOfSupply})`,
            amount: totalGstPaise,
            currency: "INR",
            quantity: 1,
          });
        }
      }

      const basePayload: Record<string, any> = {
        type: "invoice",
        description: `Tax Invoice ${invoiceNumber} — AquaForce 1400 Commercial B2B V2.0 (${
          invoiceDetails.isIntraState ? "CGST 9% + SGST 9%" : "IGST 18%"
        })`,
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
          gstSplit: invoiceDetails.isIntraState ? "CGST 9% + SGST 9%" : "IGST 18%",
          ...(cleanGstin ? { gstNumber: cleanGstin } : {}),
        },
      };

      let invoice: any;
      try {
        invoice = await (razorpay.invoices as any).create(basePayload);
      } catch (err1: any) {
        const msg1 = err1?.error?.description || err1?.message || "";
        console.warn(`[Razorpay Invoice] Primary create failed (${msg1}), trying safe fallback...`);

        const strippedCodeItems: Record<string, any>[] = lineItemsGst.map(
          ({ hsn_code: _h, sac_code: _s, ...rest }) => rest
        );
        const fallbackPayload: Record<string, any> = {
          ...basePayload,
          line_items: msg1.toLowerCase().includes("tax") || msg1.toLowerCase().includes("hsn") || msg1.toLowerCase().includes("sac") ? strippedCodeItems : lineItemsGst,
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
            line_items: strippedCodeItems,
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
