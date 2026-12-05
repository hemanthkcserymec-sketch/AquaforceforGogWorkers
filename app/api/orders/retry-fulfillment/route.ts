import { NextResponse } from "next/server";
import { createDelhiveryShipment } from "@/lib/delhivery";
import { createShiprocketShipment } from "@/lib/shiprocket";
import { orderStore } from "@/lib/orderStore";
import { executeOrderFulfillment } from "@/lib/fulfillment";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { orderId: rawOrderId } = body || {};

    if (rawOrderId && !body?.forceManual) {
      const existingOrder = await orderStore.getOrderById(String(rawOrderId).trim());
      if (existingOrder) {
        const result = await executeOrderFulfillment(existingOrder.id);
        return NextResponse.json({
          success: Boolean(result.waybill),
          orderId: existingOrder.id,
          invoiceNumber: result.invoiceNumber,
          courier: result.courier || "Delhivery",
          waybill: result.waybill || "",
          shipmentId: result.shipmentId || "",
          googleSheetSynced: result.googleSheetSynced,
          invoiceEmailSent: result.invoiceEmailSent,
          error: result.error,
        });
      }
    }

    const {
      orderId = `ORD_${Date.now()}`,
      fullName = "Customer",
      email = "customer@example.com",
      phone = "9999999999",
      altPhone = "",
      deliveryAddress = "",
      city = "",
      state = "",
      pincode = "",
      product = "Cordless AquaForce® 1400 High-pressure Washer System",
      quantity = 1,
      amount = 44991,
      paymentMode = "Pre-paid",
      codAmount = 0,
      advanceAmount = 44991,
    } = body;

    let courier = "Delhivery";
    let waybill = "";
    let error = "";

    // 1. Primary: Delhivery
    try {
      const delhiveryRes = await createDelhiveryShipment({
        orderId,
        fullName,
        email,
        phone,
        altPhone,
        deliveryAddress,
        city,
        state,
        pincode,
        product,
        quantity,
        amount,
        paymentMode: paymentMode === "COD" ? "COD" : "Pre-paid",
        codAmount,
        advanceAmount,
      });

      if (delhiveryRes.success && delhiveryRes.waybill) {
        waybill = String(delhiveryRes.waybill);
        courier = "Delhivery";
      } else {
        error = delhiveryRes.error || "Delhivery shipment creation failed";
      }
    } catch (delhiveryErr: any) {
      error = delhiveryErr.message || "Delhivery API call failed";
    }

    // 2. Fallback: Shiprocket
    if (!waybill) {
      try {
        const shipmentResult = await createShiprocketShipment({
          orderId,
          fullName,
          email,
          phone,
          altPhone,
          deliveryAddress,
          city,
          state,
          pincode,
          product,
          quantity,
          amount,
          paymentMode: paymentMode === "COD" ? "COD" : "Pre-paid",
          codAmount,
        });

        if (shipmentResult.success && (shipmentResult.awbCode || shipmentResult.shipmentId)) {
          waybill = String(shipmentResult.awbCode || shipmentResult.shipmentId);
          courier = shipmentResult.courierName || "Shiprocket";
          error = "";
        } else {
          error = `Delhivery: ${error}; Shiprocket: ${shipmentResult.error}`;
        }
      } catch (shipErr: any) {
        error = `Delhivery: ${error}; Shiprocket fallback error: ${shipErr.message}`;
      }
    }

    // Update Google Sheet with Waybill if generated
    if (waybill) {
      try {
        const sheetUrl =
          process.env.GOOGLE_SHEET_PURCHASE_URL ||
          process.env.GOOGLE_SHEET_MAIN_URL ||
          process.env.GOOGLE_SHEET_URL ||
          "https://script.google.com/macros/s/AKfycbw3g3cvD8EyWuaSIitndh3saEYpDZwieoyEFM2FJhGVxPcqIBUPobj_dUDkeE52QOV6/exec";
        await fetch(sheetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "UPDATE_WAYBILL",
            orderId,
            waybill,
            courier,
            timestamp: new Date().toISOString(),
          }),
        });
      } catch (sheetErr: any) {
        console.warn("[Retry Fulfillment] Google Sheet waybill update warning:", sheetErr.message);
      }
    }

    return NextResponse.json({
      success: Boolean(waybill),
      courier,
      waybill,
      error: error || undefined,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
