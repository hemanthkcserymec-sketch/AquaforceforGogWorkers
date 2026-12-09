"use client";

import { useEffect } from "react";
import { resolveMasterAccountUrl } from "@/lib/masterAccountUrl";

export default function GigWorkersMasterAccountRedirect() {
  useEffect(() => {
    const query = typeof window !== "undefined" ? window.location.search : "";
    window.location.replace(`${resolveMasterAccountUrl()}${query}`);
  }, []);

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center gap-3 p-4 font-open-sans text-[#0f172a]">
      <div className="size-8 border-2 border-[#0066cc] border-t-transparent rounded-full animate-spin" />
      <p className="text-sm font-semibold text-[#526176]">
        Redirecting to your unified PROMEC Account...
      </p>
    </div>
  );
}
