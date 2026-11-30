"use client";

import { X, Printer, ExternalLink } from "lucide-react";
import { PromecOrder } from "@/lib/orderStore";
import { convertOrderToInvoiceDetails } from "@/lib/invoiceUtils";
import RazorpayInvoiceSheet from "@/components/invoice/RazorpayInvoiceSheet";

interface InvoiceModalProps {
  order: PromecOrder | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function InvoiceModal({ order, isOpen, onClose }: InvoiceModalProps) {
  if (!isOpen || !order) return null;

  const invoice = convertOrderToInvoiceDetails(order);
  const officialUrl = order.payment?.razorpayInvoiceUrl || order.payment?.invoiceUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200 font-open-sans">
      <div className="relative w-full max-w-[820px] max-h-[92vh] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900">
        {/* Modal Controls Bar (Hidden during print) */}
        <div className="print:hidden flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 font-montserrat">
              GST Tax Invoice Preview
            </span>
            <span className="text-xs font-montserrat font-bold text-cyan-700 tracking-wide">
              {invoice.invoiceNumber}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {officialUrl && (
              <a
                href={officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold font-montserrat rounded-lg transition-colors cursor-pointer shadow-2xs"
              >
                <ExternalLink size={13} />
                <span>Razorpay GST Invoice</span>
              </a>
            )}
            <a
              href={`/aquaforceforgigworkers/invoices/${encodeURIComponent(
                invoice.invoiceNumber
              )}?orderId=${encodeURIComponent(order.id)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold font-montserrat rounded-lg transition-colors"
            >
              <ExternalLink size={13} />
              <span>Full Page</span>
            </a>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0066cc] hover:bg-[#0052b3] text-white text-xs font-bold font-montserrat rounded-lg transition-colors cursor-pointer"
            >
              <Printer size={14} />
              <span>Print / Save PDF</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Invoice Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 print:bg-white print:p-0">
          <RazorpayInvoiceSheet invoice={invoice} />
        </div>
      </div>
    </div>
  );
}
