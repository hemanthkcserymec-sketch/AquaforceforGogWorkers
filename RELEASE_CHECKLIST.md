# Mandatory Testing & Deployment Checklist (Before Every Release)

No code or asset change may be pushed/deployed to production (`promectools.in/aquaforceforservicepartner`) until **all 7 sections** below pass.

---

## 1. Complete Functionality Testing
- [ ] Run automated pre-release verification gate:
  ```bash
  npm run verify
  ```
  *(Verifies all static assets exist on disk, zero unencoded `&` in paths, all `.webp` images `<= 450 KB`, single video player mount with `preload="none"`, `Categories` dropdown guard, production `next build`, all 10 routes returning `200`, critical SVG/image/MP4 endpoints, and `400` validation guards on OTP/Enquiry/Orders/Payments/Contact APIs.)*
- [ ] Verify all landing page CTAs open the right flow:
  - **BUY NOW** (Header, Hero slides 1–4, Sale Ticker, Promo Banner, Wash Without Limits, CTA Banner, Mobile Sticky Bar) → Mobile Verification OTP modal → Checkout (`OrderModal`)
  - **BULK INQUIRY** (Hero slides 1–4) → `/inquiryform`
  - **Header → Categories**:
    - `Autocare` → `https://www.promectools.in/aquaforceforautocare`
    - `Service Partners` → `/aquaforceforservicepartner`
    - `Home Care` → `/inquiryform?category=Home+Care...`
    - `Corporate & Facility Care` → `/inquiryform?category=Corporate+%26+Facility+Care...`
  - **My Account** (Header avatar & Footer) → Unified PROMEC Master Account (`/account` on unified host)
- [ ] Verify checkout & payment options in `OrderModal`:
  - Variant / color / quantity toggles update pricing accurately
  - Razorpay UPI / QR / Card / Netbanking / EMI / 10% COD Advance create orders cleanly and verify signature before redirecting to `/thank-you`
- [ ] Verify Bulk Inquiry submission (`/inquiryform` → `/api/enquiry` → `/inquiryform/thank-you`)

## 2. Device & Browser Testing
- [ ] **Desktop (≥ 1280px)**: Chrome, Safari, Edge — hover + click `Categories` stays open, click `Autocare` opens cleanly, zero horizontal overflow, zero console errors, no 404/400 assets.
- [ ] **Mobile (375px–430px)**: Chrome (Android) & Safari (iOS) — hamburger menu, navbar `Categories` pill, sticky `BUY NOW` bar, touch swipe on Hero & Use Cases, no overlapping modals.

## 3. Sales Funnel Validation
- [ ] **Purchase Funnel**: Ad Landing (`/aquaforceforservicepartner`) → `BUY NOW` → OTP Verification (`/api/otp/send` + `/api/otp/verify`) → Checkout (`/api/orders/create`) → Payment (`/api/payments/verify`) → `/thank-you` → Order visible in Account.
- [ ] **Lead Generation Funnel**: Ad Landing / `Categories` → `BULK INQUIRY` (`/inquiryform`) → Submit (`/api/enquiry`) → `/inquiryform/thank-you` + Google Sheet row + WhatsApp confirmation.

## 4. Tracking & Analytics Verification
- [ ] Verify **Google Tag Manager** (`GTM-W9LLLTN9`) loads and `window.dataLayer` records:
  - `begin_checkout` when `OrderModal` opens
  - `generate_lead` on OTP verification (`otp_verified`) and `/inquiryform/thank-you` (`inquiry_form`)
  - `purchase` on successful checkout & `/thank-you` (deduplicated per `orderId` / `paymentId`)
- [ ] Verify **Meta Pixel** (`2138988830323885`) fires in Meta Pixel Helper / Events Manager:
  - `PageView` on load
  - `InitiateCheckout` on `OrderModal` open
  - `Lead` on OTP verification & `/inquiryform/thank-you`
  - `Purchase` once per confirmed order (no duplicate firing on redirect/refresh)

## 5. Backup & Rollback Plan (Mandatory Before Deploy)
- [ ] Create a dated local backup tag & branch before deploying:
  ```bash
  git tag -a "backup-$(date +%Y%m%d-%H%M)" -m "Pre-release backup"
  git branch "backup/$(date +%Y%m%d-%H%M)"
  ```
- [ ] Record current live Vercel deployment URL / ID before promoting the new build.
- [ ] **Immediate Rollback Procedure**:
  - **Vercel**: Promote the previous healthy deployment from Vercel Dashboard → Deployments → `...` → *Instant Rollback* (or `vercel rollback <deployment-url>`).
  - **Git**: `git revert <bad-commit>` (or reset release branch to the `backup-*` tag) and redeploy.

## 6. Final QA Approval
- [ ] Automated check passed: `npm run verify` exited with `0`
- [ ] Manual funnel & device checks completed
- [ ] QA Sign-off (Name / Date / Commit SHA): ___________________________

## 7. Post-Deployment Monitoring (First 30 Minutes After Live)
- [ ] Run live release gate against production:
  ```bash
  node scripts/verify-release.mjs --url=https://www.promectools.in
  ```
- [ ] Open `https://www.promectools.in/aquaforceforservicepartner` in an incognito window:
  - Confirm Hero loads under 2 seconds, zero 404/400 requests in DevTools Network tab, and **Categories → Autocare** opens `https://www.promectools.in/aquaforceforautocare`.
- [ ] Verify live health endpoint: `https://www.promectools.in/aquaforceforservicepartner/api/health` returns `{"status":"healthy"}`.
- [ ] Monitor Google Sheets (Signups & Enquiries), Razorpay Dashboard (payments/webhooks), Shiprocket/Delhivery shipments, and Meta Events Manager for real-time events.
