# Security Review — GC Net Booking

**Branch:** `main`
**Review commit:** `9a51ec2` — *feat: unify Tokyo Light theme, polish checkout flow, and harden payment idempotency* (plus untracked pricing/PDF work)
**Date:** 2026-12-16
**Reviewer:** Senior security engineer (focused PR review)
**Verdict:** ✅ **No HIGH or MEDIUM confidence exploitable vulnerabilities introduced by this change set.**

---

## 1. Summary

This change set touches money handling (Midtrans charge/snap/webhook), authentication/session issuance, booking lifecycle, admin PDF revenue import, and a new pricing simulator. Every untrusted-input path was traced from entry point to sink.

The code is **defensively written throughout**: HMAC-signed sessions, constant-time comparisons, webhook signature verification, server-side price derivation, parameterized Supabase queries, server-side admin gating, input validation at trust boundaries, and HTML escaping in generated email.

No finding met the reporting bar (concrete, exploitable, ≥80% confidence). Lower-severity hardening notes are listed in §4.

---

## 2. Scope

| Area | Files reviewed |
|------|----------------|
| Auth & session | `src/lib/auth.ts`, `api/auth/login/route.ts`, `api/auth/passkey/route.ts` |
| Booking lifecycle | `api/bookings/route.ts`, `api/bookings/[id]/route.ts`, `api/bookings/[id]/receipt/route.tsx` |
| Payments | `api/midtrans/charge/route.ts`, `api/midtrans/snap/route.ts`, `api/midtrans/qr/route.tsx`, `src/lib/midtrans.ts` |
| Admin | `api/admin/payments/route.ts` |
| PDF import | `api/upload-pdf/route.ts`, `api/pricing/parse-pdf/route.ts`, `src/lib/pdf-extract.ts`, `src/lib/pricing-helper.ts` |
| Email | `src/lib/invoice.ts` |

Methodology: repository context research → comparison of new code against existing secure patterns → per-file data-flow vulnerability assessment (input validation, authN/authZ, crypto/secrets, injection/RCE, data exposure).

---

## 3. Threat-by-threat analysis

### 3.1 Payment amount tampering — NOT VULNERABLE
- **Category:** business-logic / price manipulation
- **Finding:** Browser-supplied amounts are never trusted. `charge` and `snap` read `price` from the booking's paket in the DB and recompute `onlinePrice(price, channel)` server-side (`api/midtrans/charge/route.ts:72-76`, `api/midtrans/snap/route.ts:71-75`).
- Custom paket in booking creation accepts only a price from the browser; name and duration are derived server-side via `customPaketFor`, validated for the Rp1.000 multiple and min/max bounds (`api/bookings/route.ts:80-84`), and an existing custom-paket id is re-checked so a forged price cannot be smuggled in (`api/bookings/route.ts:118-121`).
- Webhook `syncOrderPayment` independently re-queries Midtrans and requires the settled `gross_amount` to equal one of `acceptedOnlineAmounts(price)` before marking paid (`src/lib/midtrans.ts:271-278`).

### 3.2 Payment / webhook forgery — NOT VULNERABLE
- **Category:** authentication / integrity
- **Finding:** `isValidNotification` verifies the Midtrans SHA512 `signature_key` over `order_id + status_code + gross_amount + serverKey` with `crypto.timingSafeEqual` and length guard (`src/lib/midtrans.ts:46-54`).
- A booking is marked paid only after the server's own Status API call returns a settled/accepted transaction — never on the browser's claim. The `unpaid → paid` flip is an atomic conditional update (`.eq('payment_status','unpaid')`), so concurrent webhook + status poll cannot double-log (`src/lib/midtrans.ts:280-289`).
- Reused booking-id protection: an order whose booking `created_at` is newer than the order's embedded timestamp is rejected as a reused id needing manual refund (`src/lib/midtrans.ts:264-269`).

### 3.3 QR-download SSRF / open proxy — NOT VULNERABLE
- **Category:** SSRF
- **Finding:** `qr/route.tsx` accepts only `kind` + a UUID `tx`, rebuilds the URL through `qrImageUrl`, which re-parses against the strict `QR_PATH` regex and prepends a fixed `api.midtrans.com` / sandbox base (`src/lib/midtrans.ts:56-70`). The query string controls neither host nor protocol — path-only, fixed host. Excluded SSRF class even if it were host-free.

### 3.4 Authentication bypass / session forgery — NOT VULNERABLE
- **Category:** authN / session management
- **Findings:**
  - Admin session token = `base64url(payload).HMAC-SHA256(payload)`, verified with length check + `crypto.timingSafeEqual`, then expiry check (`src/lib/auth.ts:39-64`). `ADMIN_SESSION_SECRET` is fail-closed (throws if unset).
  - Credential comparison uses `safeStringEqual` (constant-time) for owner/admin passwords (`api/auth/login/route.ts:80-91`).
  - Staff passwords: scrypt with 16-byte per-account random salt; legacy HMAC hashes auto-upgraded to scrypt on successful login (`src/lib/auth.ts:109-142`).
  - Owner passkey token is independently HMAC-signed and verified (`src/lib/auth.ts:158-191`); `isOwnerAuthorized` checks role, cookie token, and header (`src/lib/auth.ts:196-217`).
  - Session cookie is `httpOnly`, `secure` in production, `sameSite: lax`. The `admin_unlocked` cookie is explicitly a UI-only indicator, not an authority source.
  - Member identity for bookings comes from the Supabase bearer token (`getMemberUser`), never from the request body (`api/bookings/route.ts:70-72`).

### 3.5 PDF upload — XXE / injection / path traversal / RCE — NOT VULNERABLE
- **Category:** file upload / injection
- **Findings:** Both PDF endpoints require `isAdminRequest` (`api/upload-pdf/route.ts:8-10`, `api/pricing/parse-pdf/route.ts:7-12`). `extractPdfTextFromFile` enforces MIME/extension, size (1 byte–25 MB), and the `%PDF-` magic header before parsing (`src/lib/pdf-extract.ts:17-34`).
- Parsing only extracts text for numeric regex aggregation (`pricing-helper.ts`). No XML entity expansion reachable, no filesystem writes driven by PDF content, no shell/`exec`. The parsed total is written through the parameterized Supabase client.

### 3.6 SQL / NoSQL injection — NOT VULNERABLE
- **Category:** injection
- **Finding:** All database access uses the Supabase JS client with parameterized `.eq()/.insert()/.update()` filters. No string-concatenated queries anywhere in the diff. Admin-supplied `customName` / `customPrice` in `edit_paket` are passed as bound values and `Number()`-coerced (`api/bookings/[id]/route.ts:237-248`).

### 3.7 XSS / email header injection — NOT VULNERABLE
- **Category:** XSS / injection
- **Findings:** Invoice recipient email is regex-validated and length-capped (`normalizeEmail`, `src/lib/invoice.ts:8-14`). All interpolated values in the HTML email go through `escapeHtml`, including `statusUrl` (`src/lib/invoice.ts:62,65`).
- Receipt and QR cards render through `next/og` `ImageResponse` → PNG output, not an HTML sink, so `player_name` and paket name cannot execute script.
- React/TSX client components auto-escape; no `dangerouslySetInnerHTML` introduced.

### 3.8 IDOR / sensitive-data exposure — NOT VULNERABLE (within policy)
- **Category:** data exposure
- **Findings:** Public `GET /booking/[id]` destructures out `customer_email` and returns only a `has_email` boolean (`api/bookings/[id]/route.ts:40-54`). Receipt/QR PNGs expose only nickname, PC, paket, schedule and amount — the same fields already shown on the public queue board; no email, no real PII.

---

## 4. Hardening notes (below reporting threshold — informational only)

These are **not** exploitable vulnerabilities and are excluded by the review's scope (DOS, rate-limiting, enumeration). Listed for awareness only.

1. **Enumerable booking ids.** `GC\d{4}` = ~9000 values. `GET /booking/[id]`, `/receipt`, `/qr` are public and enumerable. Impact is limited to data already public on the queue board (no email/PII), so this is low risk, but if richer PII is ever added to those responses, switch to an unguessable id or add an ownership check.
2. **In-memory rate limiters reset per instance.** The login, passkey, booking, charge, and snap limiters live in module-scope `Map`s. On serverless (Vercel) each cold instance has its own map, so limits are per-instance, not global. Fine as a speed bump; not a security control to rely on. A shared store (e.g. Upstash/Redis) would make them authoritative.
3. **`x-forwarded-for` trust.** Client IP is taken from the first `x-forwarded-for` entry. Acceptable behind Vercel's proxy, which overwrites it; just be aware the value is attacker-settable if the app is ever exposed without a trusted proxy in front.

---

## 5. Exclusions applied

Per the review contract, the following were out of scope and not reported: denial-of-service / resource exhaustion, rate-limiting adequacy, secrets-at-rest on disk, outdated third-party dependency versions, path-only SSRF, log spoofing, and theoretical race conditions. The `.env.local` DANA/Midtrans credential isolation contract (gitignore + server-only usage) was respected and not inspected for contents.

---

## 6. Conclusion

The payment, auth, and upload surfaces changed in this branch follow sound security patterns and introduce **no new exploitable weakness** at HIGH or MEDIUM confidence. The hardening notes in §4 are optional defense-in-depth, not blockers to merge.
