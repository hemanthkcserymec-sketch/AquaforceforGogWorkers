import type { PromecOrder } from "./orderStore";

export const COMPANY_DETAILS = {
  legalName: "AMEC MOBILITY PRIVATE LIMITED",
  brandName: "PROMEC AQUAFORCE",
  segmentLabel: "Commercial / Gig Workers Fleet Division",
  gstin: "27AAVCA0791L1Z0",
  cin: "U29256MH2021PTC358748",
  pan: "AAVCA0791L",
  stateName: "Maharashtra",
  stateCode: "27",
  address: "Hingna Industrial Estate, Nagpur, Maharashtra - 440016, India",
  email: "promec.india@gmail.com",
  phone: "+91 7387588963",
  website: "https://amecmobility.in/aquaforceforgigworkers",
};

const STATE_CODES: Record<string, string> = {
  "jammu and kashmir": "01",
  "jammu & kashmir": "01",
  "himachal pradesh": "02",
  punjab: "03",
  chandigarh: "04",
  uttarakhand: "05",
  uttaranchal: "05",
  haryana: "06",
  delhi: "07",
  "new delhi": "07",
  "nct of delhi": "07",
  rajasthan: "08",
  "uttar pradesh": "09",
  bihar: "10",
  sikkim: "11",
  "arunachal pradesh": "12",
  nagaland: "13",
  manipur: "14",
  mizoram: "15",
  tripura: "16",
  meghalaya: "17",
  assam: "18",
  "west bengal": "19",
  jharkhand: "20",
  odisha: "21",
  orissa: "21",
  chhattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "dadra and nagar haveli": "26",
  "daman and diu": "26",
  maharashtra: "27",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  pondicherry: "34",
  "andaman and nicobar islands": "35",
  telangana: "36",
  "andhra pradesh": "37",
  ladakh: "38",
};

export interface InvoiceLineItem {
  srNo: number;
  name: string;
  description: string;
  hsnSac: string;
  qty: number;
  unitRateInclTax: number;
  taxableUnitValue: number;
  taxableValue: number;
  gstRate: number;
  cgstRate: number;
  cgst: number;
  sgstRate: number;
  sgst: number;
  igstRate: number;
  igst: number;
  total: number;
}

export interface InvoiceDetails {
  invoiceNumber: string;
  orderId: string;
  invoiceDate: string;
  paymentDate: string;
  paymentStatus: "PAID" | "PARTIAL_COD" | "PENDING" | "REFUNDED";
  paymentMethod: string;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  razorpayInvoiceId?: string;
  onlineInvoiceUrl?: string;
  customerName: string;
  customerPhone: string;
  customerAltPhone?: string;
  customerEmail?: string;
  customerGstin?: string;
  companyName?: string;
  shippingAddress: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  placeOfSupply: string;
  isIntraState: boolean;
  items: InvoiceLineItem[];
  taxableSubtotal: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  grandTotal: number;
  isCod: boolean;
  codFee: number;
  advancePaid: number;
  balanceDue: number;
  amountPaid: number;
  amountInWords: string;
  subventionDiscount?: number;
  isNoCostEmi?: boolean;
  emiTenure?: number;
  emiBank?: string;
}

export function getStateCode(stateName?: string): string {
  if (!stateName) return COMPANY_DETAILS.stateCode;
  const normalized = stateName.trim().toLowerCase();
  if (STATE_CODES[normalized]) return STATE_CODES[normalized];
  for (const [key, code] of Object.entries(STATE_CODES)) {
    if (normalized.includes(key)) return code;
  }
  return "27";
}

export function getInvoiceNumber(orderId: string, preferredInvoiceNumber?: string): string {
  const candidates = [preferredInvoiceNumber, orderId].filter(Boolean) as string[];
  for (const c of candidates) {
    if (/^AQUA-[CR]\/INV-\d+$/i.test(c.trim())) {
      return c.trim().toUpperCase();
    }
  }
  if (preferredInvoiceNumber && preferredInvoiceNumber.startsWith("INV-")) {
    return preferredInvoiceNumber;
  }
  const suffix = orderId.replace(/^PROMEC-ORD-/i, "").slice(-8).toUpperCase();
  return `AQUA-C/INV-${suffix}`;
}

export function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function twoDigitWords(n: number): string {
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  if (n < 20) return ones[n];
  return `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`.trim();
}

function threeDigitWords(n: number): string {
  if (n === 0) return "";
  if (n < 100) return twoDigitWords(n);
  const hundreds = twoDigitWords(Math.floor(n / 100));
  const rem = n % 100;
  return `${hundreds} Hundred${rem ? " " + twoDigitWords(rem) : ""}`.trim();
}

export function convertNumberToWords(amount: number): string {
  const rounded = Math.round((Number.isFinite(amount) ? amount : 0) * 100) / 100;
  const whole = Math.floor(rounded);
  const paise = Math.round((rounded - whole) * 100);

  if (whole === 0 && paise === 0) return "Zero Rupees Only";

  const parts: string[] = [];
  let rem = whole;

  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crore > 0) parts.push(`${threeDigitWords(crore)} Crore`);

  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);

  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);

  if (rem > 0) parts.push(threeDigitWords(rem));

  let result = `Rupees ${parts.join(" ").trim()}`;
  if (paise > 0) {
    result += ` and ${twoDigitWords(paise)} Paise`;
  }
  return `${result} Only`;
}

function computeGstLineItem(
  srNo: number,
  name: string,
  description: string,
  hsnSac: string,
  qty: number,
  inclusiveTotal: number,
  isIntraState: boolean
): InvoiceLineItem {
  const gstRate = 18;
  const taxableValue = Math.round((inclusiveTotal / 1.18) * 100) / 100;
  const totalTax = Math.round((inclusiveTotal - taxableValue) * 100) / 100;

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (isIntraState) {
    cgst = Math.round((totalTax / 2) * 100) / 100;
    sgst = Math.round((totalTax - cgst) * 100) / 100;
  } else {
    igst = totalTax;
  }

  const safeQty = Math.max(1, qty);
  return {
    srNo,
    name,
    description,
    hsnSac,
    qty: safeQty,
    unitRateInclTax: Math.round((inclusiveTotal / safeQty) * 100) / 100,
    taxableUnitValue: Math.round((taxableValue / safeQty) * 100) / 100,
    taxableValue,
    gstRate,
    cgstRate: isIntraState ? 9 : 0,
    cgst,
    sgstRate: isIntraState ? 9 : 0,
    sgst,
    igstRate: isIntraState ? 0 : 18,
    igst,
    total: Math.round(inclusiveTotal * 100) / 100,
  };
}

export function convertOrderToInvoiceDetails(order: PromecOrder): InvoiceDetails {
  const stateName = order.customer?.state || COMPANY_DETAILS.stateName;
  const gstin = order.customer?.gstNumber?.trim().toUpperCase() || undefined;
  const stateCode = gstin && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : getStateCode(stateName);
  const isIntraState = stateCode === COMPANY_DETAILS.stateCode;

  const isCod = order.payment?.method === "COD_ADVANCE";
  const codFee = Math.round(order.pricing?.codFeeInINR || 0);
  const itemsRawTotal = (order.items || []).reduce(
    (sum, item) => sum + (item.totalAmountInINR || item.unitPriceInINR * (item.quantity || 1)),
    0
  );
  const discount = Math.round(order.pricing?.discountInINR || 0);
  const grandTotal =
    Math.round(order.pricing?.finalTotalInINR || 0) || Math.max(0, itemsRawTotal - discount + codFee);

  const productInclusiveTarget = Math.max(0, grandTotal - codFee);
  const lineItems: InvoiceLineItem[] = [];

  const sourceItems =
    order.items && order.items.length > 0
      ? order.items
      : [
          {
            productId: "aquaforce-commercial",
            productName: "PROMEC Aquaforce Pro Commercial Kit",
            variantId: "default",
            variantName: "Standard Fleet Kit",
            color: "Standard",
            quantity: 1,
            unitPriceInINR: productInclusiveTarget,
            unitMrpInINR: productInclusiveTarget,
            totalAmountInINR: productInclusiveTarget,
          },
        ];

  const baseSum = sourceItems.reduce(
    (sum, item) => sum + (item.totalAmountInINR || item.unitPriceInINR * (item.quantity || 1)),
    0
  );

  let allocated = 0;
  sourceItems.forEach((item, idx) => {
    const rawLine = item.totalAmountInINR || item.unitPriceInINR * (item.quantity || 1);
    const isLast = idx === sourceItems.length - 1;
    const lineTotal = isLast
      ? Math.max(0, productInclusiveTarget - allocated)
      : baseSum > 0
      ? Math.round((rawLine / baseSum) * productInclusiveTarget)
      : productInclusiveTarget;
    allocated += lineTotal;

    lineItems.push(
      computeGstLineItem(
        idx + 1,
        item.productName || "PROMEC Aquaforce Commercial Pressure Washer",
        `${item.variantName || "Commercial Edition"}${item.color ? ` (${item.color})` : ""}`,
        "8424",
        item.quantity || 1,
        lineTotal,
        isIntraState
      )
    );
  });

  if (codFee > 0) {
    lineItems.push(
      computeGstLineItem(
        lineItems.length + 1,
        "COD Processing & Logistics Handling Fee",
        "Cash-on-Delivery carrier & collection charges",
        "996812",
        1,
        codFee,
        isIntraState
      )
    );
  }

  const taxableSubtotal =
    Math.round(lineItems.reduce((sum, l) => sum + l.taxableValue, 0) * 100) / 100;
  const totalCgst = Math.round(lineItems.reduce((sum, l) => sum + l.cgst, 0) * 100) / 100;
  const totalSgst = Math.round(lineItems.reduce((sum, l) => sum + l.sgst, 0) * 100) / 100;
  const totalIgst = Math.round(lineItems.reduce((sum, l) => sum + l.igst, 0) * 100) / 100;
  const totalTax = Math.round((totalCgst + totalSgst + totalIgst) * 100) / 100;

  const paidFromPaise = Math.round((order.payment?.amountPaidInPaise || 0) / 100);
  const requiredFromPaise = Math.round((order.payment?.amountRequiredInPaise || 0) / 100);
  const amountPaid =
    order.payment?.status === "captured"
      ? paidFromPaise || requiredFromPaise || grandTotal
      : paidFromPaise;

  const advancePaid = isCod
    ? amountPaid > 0
      ? amountPaid
      : requiredFromPaise
    : amountPaid;

  const storedDue = Math.round((order.payment?.amountDueInPaise || 0) / 100);
  const balanceDue =
    order.orderStatus === "refunded" || order.payment?.status === "refunded"
      ? 0
      : storedDue > 0
      ? storedDue
      : isCod
      ? Math.max(0, grandTotal - advancePaid)
      : Math.max(0, grandTotal - amountPaid);

  let paymentStatus: InvoiceDetails["paymentStatus"] = "PENDING";
  if (order.payment?.status === "refunded" || order.orderStatus === "refunded") {
    paymentStatus = "REFUNDED";
  } else if (order.payment?.status === "captured") {
    paymentStatus = isCod && balanceDue > 0 ? "PARTIAL_COD" : "PAID";
  }

  const invoiceNumber = getInvoiceNumber(
    order.id,
    order.invoiceNumber || order.payment?.invoiceNumber
  );
  const invoiceDateRaw = order.payment?.capturedAt || order.createdAt || new Date().toISOString();

  const paymentMethodLabel =
    order.payment?.method === "COD_ADVANCE"
      ? "Cash on Delivery (10% Online Advance + COD Balance)"
      : order.payment?.method === "EMI"
      ? order.payment?.isNoCostEmi
        ? `No-Cost EMI${order.payment?.emiDetails?.tenure ? ` (${order.payment.emiDetails.tenure} Months)` : ""}`
        : `EMI${order.payment?.emiDetails?.tenure ? ` (${order.payment.emiDetails.tenure} Months)` : ""}`
      : `Full Online Payment${order.payment?.mode ? ` (${order.payment.mode})` : ""}`;

  return {
    invoiceNumber,
    orderId: order.id,
    invoiceDate: new Date(invoiceDateRaw).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    paymentDate: new Date(invoiceDateRaw).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    paymentStatus,
    paymentMethod: paymentMethodLabel,
    razorpayPaymentId: order.payment?.razorpayPaymentId,
    razorpayOrderId: order.payment?.razorpayOrderId,
    razorpayInvoiceId: order.payment?.razorpayInvoiceId,
    onlineInvoiceUrl: order.payment?.razorpayInvoiceUrl || order.payment?.invoiceUrl,
    customerName: order.customer?.fullName || "Customer",
    customerPhone: order.customer?.phone || "",
    customerAltPhone: order.customer?.altPhone,
    customerEmail: order.customer?.email,
    customerGstin: gstin,
    companyName: order.customer?.companyName,
    shippingAddress: order.customer?.shippingAddress || "",
    city: order.customer?.city || "",
    state: stateName,
    stateCode,
    pincode: order.customer?.pincode || "",
    placeOfSupply: `${stateName} (${stateCode})`,
    isIntraState,
    items: lineItems,
    taxableSubtotal,
    totalCgst,
    totalSgst,
    totalIgst,
    totalTax,
    grandTotal,
    isCod,
    codFee,
    advancePaid,
    balanceDue,
    amountPaid,
    amountInWords: convertNumberToWords(grandTotal),
    subventionDiscount: order.payment?.subventionDiscountInINR,
    isNoCostEmi: order.payment?.isNoCostEmi,
    emiTenure: order.payment?.emiDetails?.tenure,
    emiBank: order.payment?.emiDetails?.bank,
  };
}
