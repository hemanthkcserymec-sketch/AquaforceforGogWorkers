"use client";

import React from "react";
import { COMPANY_DETAILS, formatINR, type InvoiceDetails } from "@/lib/invoiceUtils";

interface RazorpayInvoiceSheetProps {
  invoice: InvoiceDetails;
}

export default function RazorpayInvoiceSheet({ invoice }: RazorpayInvoiceSheetProps) {
  return (
    <div
      id="razorpay-tax-invoice-sheet"
      className="bg-white text-slate-900 border border-slate-300 rounded-xl shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none"
    >
      {/* Top Corporate Bar */}
      <div className="bg-slate-900 text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4 print:bg-slate-900">
        <div className="flex items-center gap-3">
          <img
            src="/aquaforceforgigworkers/images/amec-shield-logo.webp"
            alt="AMEC Mobility"
            className="w-11 h-11 rounded-lg bg-white/10 p-1 object-contain"
          />
          <div>
            <h1 className="text-base sm:text-lg font-extrabold tracking-wide text-white">
              {COMPANY_DETAILS.legalName}
            </h1>
            <p className="text-xs text-cyan-300 font-semibold">
              {COMPANY_DETAILS.brandName} — {COMPANY_DETAILS.segmentLabel}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-lg font-black tracking-widest text-cyan-300">TAX INVOICE</div>
          <div className="text-[11px] uppercase tracking-wider text-slate-300">
            Original for Recipient
          </div>
        </div>
      </div>

      {/* Seller & Invoice Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 px-6 py-5 border-b border-slate-200">
        <div className="text-xs text-slate-600 space-y-1">
          <p className="text-sm font-bold text-slate-900">Sold By: {COMPANY_DETAILS.legalName}</p>
          <p>{COMPANY_DETAILS.address}</p>
          <p>
            <span className="font-semibold text-slate-800">GSTIN:</span> {COMPANY_DETAILS.gstin} &nbsp;|&nbsp;{" "}
            <span className="font-semibold text-slate-800">CIN:</span> {COMPANY_DETAILS.cin}
          </p>
          <p>
            Email: {COMPANY_DETAILS.email} &nbsp;|&nbsp; Helpline: {COMPANY_DETAILS.phone}
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Invoice Number:</span>
            <span className="font-bold text-cyan-700 font-mono text-sm">{invoice.invoiceNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Invoice Date:</span>
            <span className="font-semibold text-slate-900">{invoice.invoiceDate}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Checkout Reference:</span>
            <span className="font-mono text-[11px] text-slate-700">{invoice.orderId}</span>
          </div>
          {invoice.razorpayPaymentId && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Payment ID:</span>
              <span className="font-mono text-[11px] text-slate-700">{invoice.razorpayPaymentId}</span>
            </div>
          )}
          <div className="flex justify-between items-center gap-2 pt-1 border-t border-slate-200">
            <span className="text-slate-500">Payment Status:</span>
            {invoice.paymentStatus === "PARTIAL_COD" ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                COD ADVANCE PAID
              </span>
            ) : invoice.paymentStatus === "PAID" ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                PAID IN FULL
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px]">
                {invoice.paymentStatus}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Customer & Supply Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 px-6 py-5 border-b border-slate-200 text-xs">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Billed &amp; Shipped To
          </p>
          <p className="text-sm font-bold text-slate-900">{invoice.customerName}</p>
          {invoice.companyName && <p className="font-medium text-slate-700">{invoice.companyName}</p>}
          <p className="text-slate-600">{invoice.shippingAddress}</p>
          <p className="text-slate-600">
            {invoice.city}, {invoice.state} - {invoice.pincode}
          </p>
          <p className="text-slate-700">
            Phone: <span className="font-semibold">{invoice.customerPhone}</span>
            {invoice.customerAltPhone ? ` / ${invoice.customerAltPhone}` : ""}
          </p>
          {invoice.customerEmail && <p className="text-slate-600">Email: {invoice.customerEmail}</p>}
          {invoice.customerGstin && (
            <p className="font-bold text-cyan-700">Customer GSTIN: {invoice.customerGstin}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Place of Supply &amp; Payment Details
          </p>
          <p>
            <span className="text-slate-500">Place of Supply:</span>{" "}
            <strong className="text-slate-900">{invoice.placeOfSupply}</strong>
          </p>
          <p>
            <span className="text-slate-500">GST Jurisdiction:</span>{" "}
            <strong className="text-slate-900">
              {invoice.isIntraState
                ? "Intra-State Supply (CGST 9% + SGST 9%)"
                : "Inter-State Supply (IGST 18%)"}
            </strong>
          </p>
          <p>
            <span className="text-slate-500">Payment Mode:</span>{" "}
            <strong className="text-slate-900">{invoice.paymentMethod}</strong>
          </p>
          <div className="pt-2 flex items-center gap-2 text-[11px] text-slate-500">
            <span>Secured by</span>
            <img
              src="/aquaforceforgigworkers/images/razorpay-logo.svg"
              alt="Razorpay"
              className="h-4 object-contain"
            />
          </div>
        </div>
      </div>

      {/* Itemized Tax Table */}
      <div className="px-6 py-5 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-y border-slate-300 text-slate-600 uppercase text-[10px] tracking-wider">
              <th className="py-2.5 px-2">#</th>
              <th className="py-2.5 px-2">Item &amp; Specification</th>
              <th className="py-2.5 px-2 text-center">HSN/SAC</th>
              <th className="py-2.5 px-2 text-center">Qty</th>
              <th className="py-2.5 px-2 text-right">Taxable Value</th>
              {invoice.isIntraState ? (
                <>
                  <th className="py-2.5 px-2 text-right">CGST (9%)</th>
                  <th className="py-2.5 px-2 text-right">SGST (9%)</th>
                </>
              ) : (
                <th className="py-2.5 px-2 text-right">IGST (18%)</th>
              )}
              <th className="py-2.5 px-2 text-right">Total (Incl. GST)</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.srNo} className="border-b border-slate-200">
                <td className="py-3 px-2 align-top text-slate-600">{item.srNo}</td>
                <td className="py-3 px-2 align-top">
                  <p className="font-bold text-slate-900">{item.name}</p>
                  <p className="text-[11px] text-slate-500">{item.description}</p>
                </td>
                <td className="py-3 px-2 align-top text-center font-mono text-slate-700">
                  {item.hsnSac}
                </td>
                <td className="py-3 px-2 align-top text-center font-semibold">{item.qty}</td>
                <td className="py-3 px-2 align-top text-right">{formatINR(item.taxableValue)}</td>
                {invoice.isIntraState ? (
                  <>
                    <td className="py-3 px-2 align-top text-right">{formatINR(item.cgst)}</td>
                    <td className="py-3 px-2 align-top text-right">{formatINR(item.sgst)}</td>
                  </>
                ) : (
                  <td className="py-3 px-2 align-top text-right">{formatINR(item.igst)}</td>
                )}
                <td className="py-3 px-2 align-top text-right font-bold text-slate-900">
                  {formatINR(item.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Summary & Amount in Words */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <div className="space-y-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Invoice Amount in Words
              </p>
              <p className="font-semibold text-slate-800 italic">{invoice.amountInWords}</p>
            </div>

            {invoice.isCod && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                  COD Advance &amp; Balance Breakdown
                </p>
                <div className="flex justify-between text-amber-900">
                  <span>Online Advance Paid:</span>
                  <span className="font-bold text-emerald-700">{formatINR(invoice.advancePaid)}</span>
                </div>
                <div className="flex justify-between text-amber-950 font-extrabold border-t border-amber-200 pt-1">
                  <span>Balance Payable on Delivery (COD):</span>
                  <span>{formatINR(invoice.balanceDue)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Total Taxable Value</span>
              <span className="font-semibold text-slate-900">
                {formatINR(invoice.taxableSubtotal)}
              </span>
            </div>
            {invoice.isIntraState ? (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>CGST @ 9%</span>
                  <span className="font-semibold text-slate-900">{formatINR(invoice.totalCgst)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>SGST @ 9%</span>
                  <span className="font-semibold text-slate-900">{formatINR(invoice.totalSgst)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-slate-600">
                <span>IGST @ 18%</span>
                <span className="font-semibold text-slate-900">{formatINR(invoice.totalIgst)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t-2 border-slate-900 text-sm font-extrabold text-slate-900">
              <span>Grand Total (Incl. GST)</span>
              <span>{formatINR(invoice.grandTotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>Amount Received Online</span>
              <span>{formatINR(invoice.amountPaid)}</span>
            </div>
            {invoice.balanceDue > 0 && (
              <div className="flex justify-between text-amber-700 font-bold">
                <span>Balance Due (COD)</span>
                <span>{formatINR(invoice.balanceDue)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer / Authorised Signatory */}
      <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-end justify-between gap-4 text-[11px] text-slate-500">
        <div>
          <p className="font-semibold text-slate-700">Declaration:</p>
          <p>
            We declare that this invoice shows the actual price of the goods described and that all
            particulars are true and correct. Subject to Nagpur jurisdiction.
          </p>
        </div>
        <div className="text-right">
          <img
            src="/aquaforceforgigworkers/images/promec-badge-logo.png"
            alt="PROMEC"
            className="h-7 ml-auto mb-1 object-contain"
          />
          <p className="font-bold text-slate-800">For {COMPANY_DETAILS.legalName}</p>
          <p className="text-[10px]">Authorised Signatory (Digitally Verified)</p>
        </div>
      </div>
    </div>
  );
}
