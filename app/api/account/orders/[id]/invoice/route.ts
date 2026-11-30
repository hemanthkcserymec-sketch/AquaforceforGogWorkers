import { NextResponse } from "next/server";
import { orderStore } from "@/lib/orderStore";
import { createAndIssueRazorpayInvoice } from "@/lib/razorpayInvoice";
import { ensureOrderInvoiceNumber } from "@/lib/orderSequence";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const url = new URL(req.url);
    const lookupId = url.searchParams.get("orderId") || (id ? decodeURIComponent(id) : "");
    if (!lookupId) {
      return NextResponse.json({ success: false, error: "Order ID is required" }, { status: 400 });
    }

    let order = await orderStore.getOrderById(lookupId);
    if (!order) {
      return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 });
    }

    const existingUrl = order.payment.razorpayInvoiceUrl || order.payment.invoiceUrl;
    if (existingUrl && order.payment.razorpayInvoiceId) {
      const invoiceNumber =
        order.invoiceNumber || order.payment.invoiceNumber || (await ensureOrderInvoiceNumber(order.id));
      return NextResponse.json({
        success: true,
        invoiceNumber,
        invoiceId: order.payment.razorpayInvoiceId,
        invoiceUrl: existingUrl,
      });
    }

    if (order.payment.status === "captured") {
      const invoiceNumber = await ensureOrderInvoiceNumber(order.id);
      order = (await orderStore.getOrderById(order.id)) || order;
      const result = await createAndIssueRazorpayInvoice(order, order.payment.razorpayPaymentId);
      if (result.success) {
        return NextResponse.json({
          success: true,
          invoiceNumber,
          invoiceId: result.invoiceId,
          invoiceUrl: result.invoiceUrl,
        });
      }
    }

    return NextResponse.json({
      success: false,
      message: "Razorpay invoice is not yet available for this order",
    });
  } catch (error: any) {
    console.error("Error in /api/account/orders/[id]/invoice:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to retrieve invoice" },
      { status: 500 }
    );
  }
}
