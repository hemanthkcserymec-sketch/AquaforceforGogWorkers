"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, Printer } from "lucide-react";
import RazorpayInvoiceSheet from "@/components/invoice/RazorpayInvoiceSheet";
import { convertOrderToInvoiceDetails, type InvoiceDetails } from "@/lib/invoiceUtils";
import type { PromecOrder } from "@/lib/orderStore";

function CommercialInvoiceContent() {
  const params = useParams<{ id?: string[] | string }>();
  const searchParams = useSearchParams();
  const queryOrderId = searchParams.get("orderId");

  const lookupId = useMemo(() => {
    if (queryOrderId) return queryOrderId;
    const raw = params?.id;
    if (Array.isArray(raw)) {
      return raw.map((seg) => decodeURIComponent(seg)).join("/");
    }
    return raw ? decodeURIComponent(raw) : "";
  }, [params, queryOrderId]);

  const [invoice, setInvoice] = useState<InvoiceDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lookupId) {
      setError("Missing invoice or order reference.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function loadInvoice() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/aquaforceforservicepartner/api/account/orders?orderId=${encodeURIComponent(lookupId)}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok || !data?.order) {
          throw new Error(data?.error || "Invoice record not found.");
        }
        if (!cancelled) {
          setInvoice(convertOrderToInvoiceDetails(data.order as PromecOrder));
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load tax invoice.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInvoice();
    return () => {
      cancelled = true;
    };
  }, [lookupId]);

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 print:bg-white print:p-0">
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/account"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-900 bg-white px-3.5 py-2 rounded-lg border border-slate-200 shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Orders
          </Link>

          {invoice && (
            <div className="flex items-center gap-2.5">
              {invoice.onlineInvoiceUrl && (
                <a
                  href={invoice.onlineInvoiceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200 px-3.5 py-2 rounded-lg"
                >
                  <ExternalLink className="w-4 h-4" />
                  Razorpay Official Invoice
                </a>
              )}
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 px-4 py-2 rounded-lg shadow-sm"
              >
                <Printer className="w-4 h-4" />
                Print / Save PDF
              </button>
            </div>
          )}
        </div>

        {loading && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-cyan-600 mx-auto mb-3" />
            <p className="text-sm text-slate-600 font-medium">Loading GST Tax Invoice...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-white rounded-xl border border-red-200 p-8 text-center space-y-3">
            <p className="text-base font-bold text-red-700">{error}</p>
            <p className="text-xs text-slate-500">
              Reference checked: <span className="font-mono">{lookupId || "N/A"}</span>
            </p>
            <Link
              href="/account"
              className="inline-flex items-center gap-2 text-sm font-semibold text-white bg-slate-900 px-4 py-2 rounded-lg"
            >
              Go to My Orders
            </Link>
          </div>
        )}

        {!loading && invoice && <RazorpayInvoiceSheet invoice={invoice} />}
      </div>
    </div>
  );
}

export default function CommercialInvoicePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 py-8 px-4">
          <div className="max-w-4xl mx-auto bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-cyan-600 mx-auto mb-3" />
            <p className="text-sm text-slate-600 font-medium">Loading GST Tax Invoice...</p>
          </div>
        </div>
      }
    >
      <CommercialInvoiceContent />
    </Suspense>
  );
}
