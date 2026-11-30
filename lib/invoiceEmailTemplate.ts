import { COMPANY_DETAILS, formatINR, type InvoiceDetails } from "./invoiceUtils";

function escapeHtml(value?: string): string {
  if (!value) return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function generateInvoiceEmailSubject(invoice: InvoiceDetails): string {
  return `Tax Invoice ${invoice.invoiceNumber} — PROMEC Aquaforce Commercial Order`;
}

export function generateInvoiceEmailHtml(
  invoice: InvoiceDetails,
  logoUrl?: string
): string {
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || "https://amecmobility.in").replace(/\/+$/, "");
  const resolvedLogo =
    logoUrl || `${siteBase}/aquaforceforgigworkers/images/amec-shield-logo-email.png`;
  const webInvoiceUrl = `${siteBase}/aquaforceforgigworkers/invoices/${encodeURIComponent(
    invoice.invoiceNumber
  )}?orderId=${encodeURIComponent(invoice.orderId)}`;

  const statusBadge =
    invoice.paymentStatus === "PARTIAL_COD"
      ? `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:700;font-size:11px;border:1px solid #f59e0b;">COD ADVANCE PAID • BALANCE DUE ON DELIVERY</span>`
      : invoice.paymentStatus === "PAID"
      ? `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#dcfce7;color:#166534;font-weight:700;font-size:11px;border:1px solid #22c55e;">PAID IN FULL</span>`
      : `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#f1f5f9;color:#334155;font-weight:700;font-size:11px;">${escapeHtml(
          invoice.paymentStatus
        )}</span>`;

  const itemRowsHtml = invoice.items
    .map((item) => {
      const taxCols = invoice.isIntraState
        ? `<td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;color:#334155;">${formatINR(
            item.cgst
          )}<br><span style="color:#64748b;font-size:10px;">@ ${item.cgstRate}%</span></td>
           <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;color:#334155;">${formatINR(
             item.sgst
           )}<br><span style="color:#64748b;font-size:10px;">@ ${item.sgstRate}%</span></td>`
        : `<td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;color:#334155;">${formatINR(
            item.igst
          )}<br><span style="color:#64748b;font-size:10px;">@ ${item.igstRate}%</span></td>`;

      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;">${item.srNo}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;">
            <strong style="display:block;color:#0f172a;">${escapeHtml(item.name)}</strong>
            <span style="color:#64748b;font-size:11px;">${escapeHtml(item.description)}</span>
          </td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:12px;color:#334155;">${escapeHtml(
            item.hsnSac
          )}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:12px;color:#0f172a;">${
            item.qty
          }</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;color:#334155;">${formatINR(
            item.taxableValue
          )}</td>
          ${taxCols}
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;font-weight:700;color:#0f172a;">${formatINR(
            item.total
          )}</td>
        </tr>
      `;
    })
    .join("");

  const taxHeadersHtml = invoice.isIntraState
    ? `<th style="padding:10px 8px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">CGST (9%)</th>
       <th style="padding:10px 8px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">SGST (9%)</th>`
    : `<th style="padding:10px 8px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">IGST (18%)</th>`;

  const codBreakdownHtml = invoice.isCod
    ? `
      <div style="margin-top:16px;padding:14px 16px;background:#fffbeb;border:1px solid #fbbf24;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#92400e;margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px;">
          Cash on Delivery (COD) Payment Split
        </div>
        <table width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
          <tr>
            <td style="padding:3px 0;color:#78350f;">Total Tax Invoice Value (Incl. GST${
              invoice.codFee > 0 ? " & COD Fee" : ""
            }):</td>
            <td style="padding:3px 0;text-align:right;font-weight:700;color:#0f172a;">${formatINR(
              invoice.grandTotal
            )}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#166534;">Less: Online Advance Paid (Received):</td>
            <td style="padding:3px 0;text-align:right;font-weight:700;color:#166534;">- ${formatINR(
              invoice.advancePaid
            )}</td>
          </tr>
          <tr>
            <td style="padding:6px 0 0 0;border-top:1px dashed #f59e0b;font-weight:800;color:#b45309;">Balance Payable on Delivery (COD):</td>
            <td style="padding:6px 0 0 0;border-top:1px dashed #f59e0b;text-align:right;font-size:15px;font-weight:800;color:#b45309;">${formatINR(
              invoice.balanceDue
            )}</td>
          </tr>
        </table>
      </div>
    `
    : "";

  const razorpayButtonHtml = invoice.onlineInvoiceUrl
    ? `<a href="${escapeHtml(
        invoice.onlineInvoiceUrl
      )}" target="_blank" style="display:inline-block;margin-right:10px;margin-bottom:8px;padding:11px 18px;background:#0891b2;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:6px;">
         View Razorpay Official Invoice
       </a>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(generateInvoiceEmailSubject(invoice))}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
          <!-- Header -->
          <tr>
            <td style="background:#0f172a;padding:20px 24px;color:#ffffff;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <img src="${escapeHtml(
                      resolvedLogo
                    )}" alt="AMEC PROMEC" width="44" height="44" style="vertical-align:middle;border-radius:6px;margin-right:12px;" />
                    <span style="display:inline-block;vertical-align:middle;">
                      <strong style="display:block;font-size:16px;letter-spacing:0.4px;color:#ffffff;">${escapeHtml(
                        COMPANY_DETAILS.legalName
                      )}</strong>
                      <span style="font-size:12px;color:#38bdf8;font-weight:600;">PROMEC Aquaforce — Commercial Fleet Edition</span>
                    </span>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="font-size:18px;font-weight:800;letter-spacing:1px;color:#38bdf8;">TAX INVOICE</div>
                    <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;">Original for Recipient</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Seller + Invoice Meta -->
          <tr>
            <td style="padding:20px 24px;border-bottom:1px solid #e2e8f0;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="55%" style="vertical-align:top;padding-right:12px;font-size:12px;color:#475569;line-height:1.6;">
                    <strong style="color:#0f172a;font-size:13px;">Sold By: ${escapeHtml(
                      COMPANY_DETAILS.legalName
                    )}</strong><br/>
                    ${escapeHtml(COMPANY_DETAILS.address)}<br/>
                    GSTIN: <strong style="color:#0f172a;">${escapeHtml(
                      COMPANY_DETAILS.gstin
                    )}</strong> | CIN: ${escapeHtml(COMPANY_DETAILS.cin)}<br/>
                    Email: ${escapeHtml(COMPANY_DETAILS.email)} | Helpline: ${escapeHtml(
    COMPANY_DETAILS.phone
  )}
                  </td>
                  <td width="45%" style="vertical-align:top;background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;font-size:12px;line-height:1.6;">
                    <div><span style="color:#64748b;">Invoice No:</span> <strong style="color:#0891b2;font-size:13px;">${escapeHtml(
                      invoice.invoiceNumber
                    )}</strong></div>
                    <div><span style="color:#64748b;">Invoice Date:</span> <strong>${escapeHtml(
                      invoice.invoiceDate
                    )}</strong></div>
                    <div><span style="color:#64748b;">Checkout Ref:</span> <span style="font-family:monospace;font-size:11px;">${escapeHtml(
                      invoice.orderId
                    )}</span></div>
                    ${
                      invoice.razorpayPaymentId
                        ? `<div><span style="color:#64748b;">Payment ID:</span> <span style="font-family:monospace;font-size:11px;">${escapeHtml(
                            invoice.razorpayPaymentId
                          )}</span></div>`
                        : ""
                    }
                    <div style="margin-top:6px;">${statusBadge}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Billing & Shipping -->
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #e2e8f0;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td width="52%" style="vertical-align:top;padding-right:12px;font-size:12px;line-height:1.6;">
                    <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Billed &amp; Shipped To</div>
                    <strong style="font-size:13px;color:#0f172a;">${escapeHtml(
                      invoice.customerName
                    )}</strong><br/>
                    ${
                      invoice.companyName
                        ? `<span>${escapeHtml(invoice.companyName)}</span><br/>`
                        : ""
                    }
                    ${escapeHtml(invoice.shippingAddress)}<br/>
                    ${escapeHtml(invoice.city)}, ${escapeHtml(invoice.state)} - ${escapeHtml(
    invoice.pincode
  )}<br/>
                    Phone: <strong>${escapeHtml(invoice.customerPhone)}</strong>
                    ${
                      invoice.customerEmail
                        ? `<br/>Email: ${escapeHtml(invoice.customerEmail)}`
                        : ""
                    }
                    ${
                      invoice.customerGstin
                        ? `<br/>Buyer GSTIN: <strong style="color:#0891b2;">${escapeHtml(
                            invoice.customerGstin
                          )}</strong>`
                        : ""
                    }
                  </td>
                  <td width="48%" style="vertical-align:top;font-size:12px;line-height:1.6;">
                    <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Supply &amp; Payment Info</div>
                    <div><span style="color:#64748b;">Place of Supply:</span> <strong>${escapeHtml(
                      invoice.placeOfSupply
                    )}</strong></div>
                    <div><span style="color:#64748b;">Supply Type:</span> <strong>${
                      invoice.isIntraState
                        ? "Intra-State (CGST + SGST)"
                        : "Inter-State (IGST)"
                    }</strong></div>
                    <div><span style="color:#64748b;">Payment Mode:</span> <strong>${escapeHtml(
                      invoice.paymentMethod
                    )}</strong></div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Line Items -->
          <tr>
            <td style="padding:18px 24px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
                <thead>
                  <tr style="background:#f8fafc;border-bottom:2px solid #cbd5e1;">
                    <th style="padding:10px 8px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase;">#</th>
                    <th style="padding:10px 8px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase;">Item &amp; Description</th>
                    <th style="padding:10px 8px;text-align:center;font-size:11px;color:#475569;text-transform:uppercase;">HSN/SAC</th>
                    <th style="padding:10px 8px;text-align:center;font-size:11px;color:#475569;text-transform:uppercase;">Qty</th>
                    <th style="padding:10px 8px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">Taxable</th>
                    ${taxHeadersHtml}
                    <th style="padding:10px 8px;text-align:right;font-size:11px;color:#475569;text-transform:uppercase;">Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemRowsHtml}
                </tbody>
              </table>

              <!-- Totals -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;">
                <tr>
                  <td width="52%" style="vertical-align:top;padding-right:16px;font-size:11px;color:#475569;">
                    <strong style="color:#0f172a;text-transform:uppercase;">Amount in Words:</strong><br/>
                    <span style="font-style:italic;color:#1e293b;">${escapeHtml(
                      invoice.amountInWords
                    )}</span>
                  </td>
                  <td width="48%" style="vertical-align:top;">
                    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:12px;">
                      <tr>
                        <td style="padding:4px 0;color:#64748b;">Taxable Value:</td>
                        <td style="padding:4px 0;text-align:right;font-weight:600;">${formatINR(
                          invoice.taxableSubtotal
                        )}</td>
                      </tr>
                      ${
                        invoice.isIntraState
                          ? `
                            <tr>
                              <td style="padding:4px 0;color:#64748b;">CGST (9%):</td>
                              <td style="padding:4px 0;text-align:right;font-weight:600;">${formatINR(
                                invoice.totalCgst
                              )}</td>
                            </tr>
                            <tr>
                              <td style="padding:4px 0;color:#64748b;">SGST (9%):</td>
                              <td style="padding:4px 0;text-align:right;font-weight:600;">${formatINR(
                                invoice.totalSgst
                              )}</td>
                            </tr>
                          `
                          : `
                            <tr>
                              <td style="padding:4px 0;color:#64748b;">IGST (18%):</td>
                              <td style="padding:4px 0;text-align:right;font-weight:600;">${formatINR(
                                invoice.totalIgst
                              )}</td>
                            </tr>
                          `
                      }
                      <tr>
                        <td style="padding:8px 0 4px 0;border-top:2px solid #0f172a;font-size:14px;font-weight:800;color:#0f172a;">Grand Total (Incl. GST):</td>
                        <td style="padding:8px 0 4px 0;border-top:2px solid #0f172a;text-align:right;font-size:15px;font-weight:800;color:#0f172a;">${formatINR(
                          invoice.grandTotal
                        )}</td>
                      </tr>
                      ${
                        !invoice.isCod
                          ? `
                            <tr>
                              <td style="padding:4px 0;color:#166534;font-weight:700;">Amount Paid Online:</td>
                              <td style="padding:4px 0;text-align:right;color:#166534;font-weight:700;">${formatINR(
                                invoice.amountPaid
                              )}</td>
                            </tr>
                          `
                          : ""
                      }
                    </table>
                  </td>
                </tr>
              </table>

              ${codBreakdownHtml}

              <!-- Action Links -->
              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;">
                ${razorpayButtonHtml}
                <a href="${escapeHtml(
                  webInvoiceUrl
                )}" target="_blank" style="display:inline-block;margin-bottom:8px;padding:11px 18px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;border-radius:6px;">
                  Print / Download Tax Invoice PDF
                </a>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;padding:16px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;line-height:1.6;">
              This is a computer-generated GST Tax Invoice issued by <strong>${escapeHtml(
                COMPANY_DETAILS.legalName
              )}</strong> and does not require a physical signature.<br/>
              For fleet support or GST queries, call <strong>${escapeHtml(
                COMPANY_DETAILS.phone
              )}</strong> or email <a href="mailto:${escapeHtml(
    COMPANY_DETAILS.email
  )}" style="color:#0891b2;">${escapeHtml(COMPANY_DETAILS.email)}</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
