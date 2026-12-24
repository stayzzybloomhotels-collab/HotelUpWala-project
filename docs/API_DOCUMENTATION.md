# HotelUpWala — REST API Documentation

Base URL: `http://localhost:5000/api/v1` · JSON API, plus the XML/plain-text SEO resources below · **227 endpoints** (the tables below are generated from the route files).

## 1. Conventions

**Success** `{ "success": true, "data": …, "meta": … }` · **Error** `{ "success": false, "error": { "code": "ROOM_UNAVAILABLE", "message": "…", "details": … } }`

**Pagination** `?page=1&limit=20` → `meta: { page, limit, total, totalPages }`.

**Authentication.** `POST …/login` returns `data.accessToken` (JWT, 15 min). Send `Authorization: Bearer <accessToken>`. The refresh token is an **HttpOnly, SameSite=Strict (Secure in production) cookie** scoped to that audience’s path (`hw_rt_customer` on `/api/v1/auth`, `hw_rt_vendor` on `/api/v1/vendor/auth`, `hw_rt_admin` on `/api/v1/admin/auth`). Call `POST …/refresh` (with `credentials: 'include'`) to rotate it and obtain a new access token. Re-use of an old refresh token revokes the whole login (theft detection). Logout revokes the session immediately; password change / block / role change revoke every token of the user.

**Access** column: `Public` · `Customer` · `Vendor` (any vendor account) · `Vendor (approved)` · `Admin · <permission>` (super admins pass every permission check) · `Any signed-in user`.

**Validation.** Every body/query/param is validated by Zod; unknown keys are rejected with `400 VALIDATION_ERROR` (`error.details[]` lists each field). Money in responses is in rupees (except the gateway order `amount`, which is paise).

**Idempotency.** `POST /bookings` accepts an `Idempotency-Key` header (8–100 chars). Repeating the same key returns the same booking (HTTP 200, `duplicate: true`) and never holds rooms twice.

**Dates** are `YYYY-MM-DD`. A stay is check-in inclusive → check-out exclusive.

**Common error codes** `VALIDATION_ERROR 400` · `UNAUTHORIZED / TOKEN_EXPIRED / SESSION_REVOKED 401` · `FORBIDDEN / ROLE_FORBIDDEN / PERMISSION_DENIED / VENDOR_NOT_APPROVED 403` · `NOT_FOUND 404` (also used for other users’ resources — existence is not leaked) · `CONFLICT / ROOM_UNAVAILABLE / ILLEGAL_TRANSITION / STATE_CONFLICT 409` · `COUPON_* / CAPACITY_EXCEEDED / INSUFFICIENT_BALANCE 422` · `RATE_LIMITED 429` · `PAYMENT_NOT_CONFIGURED 503`.

**Rate limits** (per IP, per 15 min unless noted): global 600 · login 10 · OTP/forgot-password 8 · register/refresh/reset 30 · contact/newsletter 20 per hour. Accounts lock for 15 min after 5 wrong passwords.

Password-reset requests return a generic accepted response to avoid revealing whether an account exists. Acceptance does not confirm email delivery; SMTP delivery failures are logged server-side.

## 2. Search & hotel details (customer-facing)

`GET /hotels` query: `city, q (name), checkIn, checkOut (both or neither), rooms, adults, children, minPrice, maxPrice, stars=3,4, minStars, amenities=pool,wi-fi (all required), propertyType=Resort,Hotel, category (slug), minRating (0-10), freeCancellation, coupleFriendly, sort=recommended|price_asc|price_desc|rating|reviews|newest, page, limit`.
With dates, only hotels that have a room type free for **every night** and large enough for the party are returned, with `pricePerNight`. Unknown cities/categories/amenities return an empty list (never “everything”).
`GET /hotels/:idOrSlug?checkIn&checkOut&rooms&adults&children` → hotel + rooms with `available`, `roomsLeft`, `pricePerNight`, `roomChargesForStay`. Private contact data and internal fields are never returned (explicit whitelist).

## 2.1 SEO resources

`GET /sitemap.xml` returns XML for public website pages, active city listings with public hotels, and hotels matching the same `Hotel.publicFilter()` used by customer search. The sitemap is read from MongoDB on each request (with a short HTTP cache window). `GET /robots.txt` returns crawler rules and points to `https://www.hotelupwala.com/sitemap.xml`.

The production customer domain exposes these resources at `/sitemap.xml` and `/robots.txt`; locally they are available at `http://localhost:5000/api/v1/sitemap.xml` and `http://localhost:5000/api/v1/robots.txt`.

## 3. Key flows with examples

```bash
# 1 registration returns after the account is saved; select a method on the account-verification page
#   SMS_ENABLED=false disables mobile OTP while email verification remains available with working SMTP.
curl $API/auth/verification-options
curl -X POST $API/auth/register -H 'content-type: application/json' \
  -d '{"name":"Asha Rao","email":"asha@example.com","mobile":"9876511111","password":"Sup3rSecret","acceptTerms":true}'
#   Request an email code (the verification page does this after the user chooses Verify Email).
curl -X POST $API/auth/resend-otp -H 'content-type: application/json' -d '{"identifier":"asha@example.com","channel":"email"}'
#   Replace <received-6-digit-code> with the actual code delivered by the selected channel.
curl -X POST $API/auth/verify-otp -H 'content-type: application/json' -d '{"identifier":"asha@example.com","channel":"email","otp":"<received-6-digit-code>"}'
curl -i -X POST $API/auth/login -H 'content-type: application/json' -d '{"identifier":"asha@example.com","password":"Sup3rSecret"}'

# A correct password for a pending account returns 403 UNVERIFIED_ACCOUNT (no session/token);
# details include the recommended channel, verification flags, email and masked mobile.
# Resend responses include resendAfterSeconds for the client countdown.

# 2 search with dates, then price the stay (server-side; send NO prices)
curl "$API/hotels?city=jaipur&checkIn=2026-12-20&checkOut=2026-12-22&adults=2"
curl -X POST $API/bookings/quote -H "Authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"hotelId":"…","roomId":"…","checkIn":"2026-12-20","checkOut":"2026-12-22","rooms":1,"adults":2,"children":0,"couponCode":"HOTEL10"}'

# 3 create booking (holds rooms for 15 min + creates the gateway order)
curl -X POST $API/bookings -H "Authorization: Bearer $T" -H "Idempotency-Key: $(uuidgen)" -H 'content-type: application/json' -d '{…same body…, "guests":[{"name":"Asha Rao"}]}'
#   → { booking:{id,bookingNumber,bookingStatus:"payment_pending",…}, payment:{orderId,amount(paise),currency,keyId,holdExpiresAt}, quote:{…} }

# 4 customer pays in Razorpay Checkout, then the frontend sends the three values Checkout returns
curl -X POST $API/payments/verify -H "Authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"razorpay_order_id":"order_…","razorpay_payment_id":"pay_…","razorpay_signature":"…"}'
#   → booking becomes "confirmed" only after signature check + gateway-side payment lookup (+ webhook as a safety net)

# 5 cancel (refund per the policy snapshot) — preview first
curl $API/bookings/$ID/cancellation-preview -H "Authorization: Bearer $T"
curl -X POST $API/bookings/$ID/cancel -H "Authorization: Bearer $T" -H 'content-type: application/json' -d '{"reason":"Plans changed"}'
```

Vendor examples: `PUT /vendor/rooms/:id/inventory {"from":"2026-12-20","to":"2026-12-31","weekdays":[5,6],"price":6500}` (date-wise price), `POST /vendor/rooms/:id/inventory/block {"from":…,"to":…,"rooms":2}`, `POST /vendor/finance/payouts {"amount":5000}`.

Webhook: `POST /payments/webhook` with `X-Razorpay-Signature` (HMAC-SHA256 of the raw body with `RAZORPAY_WEBHOOK_SECRET`) and `X-Razorpay-Event-Id`. Handled events: `payment.captured`, `order.paid`, `payment.authorized`, `payment.failed`, `refund.processed`, `refund.failed`; anything else is acknowledged and ignored.

## 4. Real-time (Socket.IO)

Connect to the same origin with `io(URL, { auth: { token: accessToken } })`. Server → client events: `ready`, `notification` (`{id,type,title,message,data}`) to the owning user, `booking:new` to the vendor room. Sockets without a valid, active user are rejected.

## 5. Endpoint reference (generated)

### Authentication — customer (`/auth`)

| Method | Path (prefix `/api/v1`) | Access             |
| ------ | ----------------------- | ------------------ |
| GET    | `/auth/verification-options` | Public          |
| POST   | `/auth/register`        | Public             |
| POST   | `/auth/verify-otp`      | Public             |
| POST   | `/auth/resend-otp`      | Public             |
| POST   | `/auth/login`           | Public             |
| POST   | `/auth/refresh`         | Cookie             |
| POST   | `/auth/logout`          | Any signed-in user |
| POST   | `/auth/logout-all`      | Customer           |
| POST   | `/auth/forgot-password` | Public             |
| POST   | `/auth/reset-password`  | Public             |
| POST   | `/auth/change-password` | Customer           |
| GET    | `/auth/me`              | Customer           |

### Authentication — vendor (`/vendor/auth`)

| Method | Path (prefix `/api/v1`)        | Access             |
| ------ | ------------------------------ | ------------------ |
| GET    | `/vendor/auth/verification-options` | Public        |
| POST   | `/vendor/auth/register`        | Public             |
| POST   | `/vendor/auth/verify-otp`      | Public             |
| POST   | `/vendor/auth/resend-otp`      | Public             |
| POST   | `/vendor/auth/login`           | Public             |
| POST   | `/vendor/auth/refresh`         | Cookie             |
| POST   | `/vendor/auth/logout`          | Any signed-in user |
| POST   | `/vendor/auth/logout-all`      | Vendor             |
| POST   | `/vendor/auth/forgot-password` | Public             |
| POST   | `/vendor/auth/reset-password`  | Public             |
| POST   | `/vendor/auth/change-password` | Vendor             |
| GET    | `/vendor/auth/me`              | Vendor             |

### Authentication — admin (`/admin/auth`) — there is NO admin registration endpoint

| Method | Path (prefix `/api/v1`)       | Access             |
| ------ | ----------------------------- | ------------------ |
| POST   | `/admin/auth/login`           | Public             |
| POST   | `/admin/auth/refresh`         | Cookie             |
| POST   | `/admin/auth/logout`          | Any signed-in user |
| POST   | `/admin/auth/logout-all`      | Admin              |
| POST   | `/admin/auth/forgot-password` | Public             |
| POST   | `/admin/auth/reset-password`  | Public             |
| POST   | `/admin/auth/change-password` | Admin              |
| GET    | `/admin/auth/me`              | Admin              |

### Public catalogue, search and content

| Method | Path (prefix `/api/v1`)                        | Access |
| ------ | ---------------------------------------------- | ------ |
| GET    | `/hotels`                                      | Public |
| GET    | `/hotels/:idOrSlug`                            | Public |
| GET    | `/hotels/:idOrSlug/reviews`                    | Public |
| GET    | `/hotels/:idOrSlug/rooms/:roomId/availability` | Public |
| GET    | `/hotels/:idOrSlug/rooms/:roomId/calendar`     | Public |
| GET    | `/public/home`                                 | Public |
| GET    | `/public/cities`                               | Public |
| GET    | `/public/categories`                           | Public |
| GET    | `/public/amenities`                            | Public |
| GET    | `/public/offers`                               | Public |
| GET    | `/public/faqs`                                 | Public |
| GET    | `/public/banners`                              | Public |
| GET    | `/public/cms/:slug`                            | Public |
| POST   | `/contact`                                     | Public |
| POST   | `/public/newsletter`                           | Public |

### Customer profile, addresses

| Method | Path (prefix `/api/v1`)   | Access   |
| ------ | ------------------------- | -------- |
| GET    | `/customer/profile`       | Customer |
| PATCH  | `/customer/profile`       | Customer |
| POST   | `/customer/profile/image` | Customer |
| GET    | `/customer/addresses`     | Customer |
| POST   | `/customer/addresses`     | Customer |
| PATCH  | `/customer/addresses/:id` | Customer |
| DELETE | `/customer/addresses/:id` | Customer |

### Customer bookings, coupons, payments

| Method | Path (prefix `/api/v1`)              | Access                  |
| ------ | ------------------------------------ | ----------------------- |
| POST   | `/payments/webhook`                  | Public (HMAC signature) |
| POST   | `/bookings/quote`                    | Customer                |
| POST   | `/coupons/validate`                  | Customer                |
| POST   | `/bookings`                          | Customer                |
| GET    | `/bookings`                          | Customer                |
| GET    | `/bookings/:id`                      | Customer                |
| GET    | `/bookings/:id/cancellation-preview` | Customer                |
| POST   | `/bookings/:id/cancel`               | Customer                |
| POST   | `/bookings/:id/cancellation-request` | Customer                |
| GET    | `/bookings/:id/invoice`              | Customer                |
| POST   | `/payments/orders`                   | Customer                |
| POST   | `/payments/verify`                   | Customer                |
| POST   | `/payments/failure`                  | Customer                |

### Wishlist, reviews, notifications, support tickets

| Method | Path (prefix `/api/v1`)               | Access             |
| ------ | ------------------------------------- | ------------------ |
| GET    | `/customer/wishlist`                  | Customer           |
| GET    | `/customer/wishlist/ids`              | Customer           |
| POST   | `/customer/wishlist/:hotelId`         | Customer           |
| DELETE | `/customer/wishlist/:hotelId`         | Customer           |
| POST   | `/customer/reviews`                   | Customer           |
| GET    | `/customer/reviews`                   | Customer           |
| GET    | `/customer/reviews/eligible-bookings` | Customer           |
| GET    | `/vendor/reviews`                     | Vendor             |
| POST   | `/vendor/reviews/:id/reply`           | Vendor             |
| GET    | `/notifications`                      | Any signed-in user |
| GET    | `/notifications/unread-count`         | Any signed-in user |
| POST   | `/notifications/read-all`             | Any signed-in user |
| POST   | `/notifications/:id/read`             | Any signed-in user |
| POST   | `/support/tickets`                    | Customer / Vendor  |
| GET    | `/support/tickets`                    | Customer / Vendor  |
| GET    | `/support/tickets/:id`                | Customer / Vendor  |
| POST   | `/support/tickets/:id/messages`       | Customer / Vendor  |
| POST   | `/support/tickets/:id/close`          | Customer / Vendor  |

### Vendor profile & KYC

| Method | Path (prefix `/api/v1`)     | Access |
| ------ | --------------------------- | ------ |
| GET    | `/vendor/profile`           | Vendor |
| PATCH  | `/vendor/profile`           | Vendor |
| POST   | `/vendor/profile/logo`      | Vendor |
| GET    | `/vendor/kyc/status`        | Vendor |
| PUT    | `/vendor/kyc/details`       | Vendor |
| POST   | `/vendor/kyc/documents`     | Vendor |
| DELETE | `/vendor/kyc/documents/:id` | Vendor |
| POST   | `/vendor/kyc/submit`        | Vendor |

### Vendor hotels, rooms, inventory

| Method | Path (prefix `/api/v1`)                     | Access            |
| ------ | ------------------------------------------- | ----------------- |
| GET    | `/vendor/hotels`                            | Vendor            |
| GET    | `/vendor/hotels/:id`                        | Vendor            |
| POST   | `/vendor/hotels`                            | Vendor (approved) |
| PATCH  | `/vendor/hotels/:id`                        | Vendor (approved) |
| PATCH  | `/vendor/hotels/:id/active`                 | Vendor (approved) |
| DELETE | `/vendor/hotels/:id`                        | Vendor (approved) |
| POST   | `/vendor/hotels/:id/images`                 | Vendor (approved) |
| PATCH  | `/vendor/hotels/:id/images`                 | Vendor (approved) |
| DELETE | `/vendor/hotels/:id/images/:imageId`        | Vendor (approved) |
| POST   | `/vendor/hotels/:id/submit`                 | Vendor (approved) |
| GET    | `/vendor/hotels/:hotelId/rooms`             | Vendor            |
| POST   | `/vendor/hotels/:hotelId/rooms`             | Vendor (approved) |
| GET    | `/vendor/rooms/:id`                         | Vendor            |
| PATCH  | `/vendor/rooms/:id`                         | Vendor (approved) |
| DELETE | `/vendor/rooms/:id`                         | Vendor (approved) |
| POST   | `/vendor/rooms/:id/images`                  | Vendor (approved) |
| DELETE | `/vendor/rooms/:id/images/:imageId`         | Vendor (approved) |
| GET    | `/vendor/rooms/:id/calendar`                | Vendor            |
| PUT    | `/vendor/rooms/:id/inventory`               | Vendor (approved) |
| POST   | `/vendor/rooms/:id/inventory/block`         | Vendor (approved) |
| POST   | `/vendor/rooms/:id/inventory/unblock`       | Vendor (approved) |
| GET    | `/vendor/hotels/:hotelId/inventory/summary` | Vendor            |

### Vendor bookings, dashboard, finance

| Method | Path (prefix `/api/v1`)              | Access            |
| ------ | ------------------------------------ | ----------------- |
| GET    | `/vendor/dashboard`                  | Vendor            |
| GET    | `/vendor/bookings`                   | Vendor            |
| GET    | `/vendor/bookings/:id`               | Vendor            |
| POST   | `/vendor/bookings/:id/accept`        | Vendor (approved) |
| POST   | `/vendor/bookings/:id/reject`        | Vendor (approved) |
| POST   | `/vendor/bookings/:id/check-in`      | Vendor (approved) |
| POST   | `/vendor/bookings/:id/check-out`     | Vendor (approved) |
| POST   | `/vendor/bookings/:id/no-show`       | Vendor (approved) |
| POST   | `/vendor/bookings/:id/cancel`        | Vendor (approved) |
| GET    | `/vendor/finance/summary`            | Vendor            |
| GET    | `/vendor/finance/transactions`       | Vendor            |
| GET    | `/vendor/finance/statement`          | Vendor            |
| GET    | `/vendor/finance/payouts`            | Vendor            |
| POST   | `/vendor/finance/payouts`            | Vendor (approved) |
| POST   | `/vendor/finance/payouts/:id/cancel` | Vendor (approved) |

### Admin — vendors (KYC, approval, commission)

| Method | Path (prefix `/api/v1`)                   | Access                     |
| ------ | ----------------------------------------- | -------------------------- |
| GET    | `/admin/vendors/`                         | Admin · vendors.view       |
| GET    | `/admin/vendors/:id`                      | Admin · vendors.view       |
| GET    | `/admin/vendors/:id/kyc/documents/:docId` | Admin · vendors.view_kyc   |
| GET    | `/admin/vendors/:id/bank`                 | Admin · vendors.view_bank  |
| PATCH  | `/admin/vendors/:id/kyc`                  | Admin · vendors.manage     |
| POST   | `/admin/vendors/:id/approve`              | Admin · vendors.manage     |
| POST   | `/admin/vendors/:id/reject`               | Admin · vendors.manage     |
| POST   | `/admin/vendors/:id/suspend`              | Admin · vendors.manage     |
| POST   | `/admin/vendors/:id/reactivate`           | Admin · vendors.manage     |
| PATCH  | `/admin/vendors/:id/commission`           | Admin · finance.commission |

### Admin — hotels (approval workflow)

| Method | Path (prefix `/api/v1`)               | Access                |
| ------ | ------------------------------------- | --------------------- |
| GET    | `/admin/hotels/`                      | Admin · hotels.view   |
| GET    | `/admin/hotels/:id`                   | Admin · hotels.view   |
| POST   | `/admin/hotels/:id/approve`           | Admin · hotels.manage |
| POST   | `/admin/hotels/:id/reject`            | Admin · hotels.manage |
| POST   | `/admin/hotels/:id/suspend`           | Admin · hotels.manage |
| POST   | `/admin/hotels/:id/reactivate`        | Admin · hotels.manage |
| PATCH  | `/admin/hotels/:id/featured`          | Admin · hotels.manage |
| POST   | `/admin/hotels/:id/clear-review-flag` | Admin · hotels.manage |

### Admin — dashboard, customers, bookings, payments, refunds, payouts, reports

| Method | Path (prefix `/api/v1`)                    | Access                               |
| ------ | ------------------------------------------ | ------------------------------------ |
| GET    | `/admin/dashboard`                         | Admin · dashboard.view               |
| GET    | `/admin/customers`                         | Admin · customers.view               |
| GET    | `/admin/customers/:id`                     | Admin · customers.view               |
| POST   | `/admin/customers/:id/block`               | Admin · customers.manage             |
| POST   | `/admin/customers/:id/unblock`             | Admin · customers.manage             |
| GET    | `/admin/bookings`                          | Admin · bookings.view                |
| GET    | `/admin/bookings/:id`                      | Admin · bookings.view                |
| POST   | `/admin/bookings/:id/cancel`               | Admin · bookings.manage              |
| POST   | `/admin/bookings/:id/cancellation-request` | Admin · bookings.manage              |
| POST   | `/admin/bookings/:id/refund`               | Admin · refunds.manage               |
| GET    | `/admin/payments`                          | Admin · payments.view                |
| POST   | `/admin/payments/reconcile`                | Admin · payments.view+refunds.manage |
| GET    | `/admin/refunds`                           | Admin · payments.view                |
| POST   | `/admin/refunds/:id/retry`                 | Admin · refunds.manage               |
| GET    | `/admin/payouts`                           | Admin · payouts.manage               |
| GET    | `/admin/payouts/:id`                       | Admin · payouts.manage               |
| POST   | `/admin/payouts/:id/approve`               | Admin · payouts.manage               |
| POST   | `/admin/payouts/:id/reject`                | Admin · payouts.manage               |
| POST   | `/admin/payouts/:id/mark-paid`             | Admin · payouts.manage               |
| POST   | `/admin/payouts/:id/mark-failed`           | Admin · payouts.manage               |
| GET    | `/admin/vendors/:id/ledger`                | Admin · payouts.manage               |
| GET    | `/admin/reports/:type`                     | Admin · reports.view                 |

### Admin — content, moderation, inbox, settings, audit, roles

| Method | Path (prefix `/api/v1`)               | Access                       |
| ------ | ------------------------------------- | ---------------------------- |
| GET    | `/admin/reviews`                      | Admin · content.manage       |
| POST   | `/admin/reviews/:id/approve`          | Admin · content.manage       |
| POST   | `/admin/reviews/:id/reject`           | Admin · content.manage       |
| GET    | `/admin/contact-messages`             | Admin · support.manage       |
| PATCH  | `/admin/contact-messages/:id`         | Admin · support.manage       |
| GET    | `/admin/support/tickets`              | Admin · support.manage       |
| GET    | `/admin/support/tickets/:id`          | Admin · support.manage       |
| POST   | `/admin/support/tickets/:id/messages` | Admin · support.manage       |
| PATCH  | `/admin/support/tickets/:id`          | Admin · support.manage       |
| POST   | `/admin/notifications/broadcast`      | Admin · notifications.manage |
| GET    | `/admin/notifications/announcements`  | Admin · notifications.manage |
| GET    | `/admin/settings`                     | Admin · settings.manage      |
| PATCH  | `/admin/settings`                     | Admin · settings.manage      |
| PATCH  | `/admin/finance/commission`           | Admin · finance.commission   |
| GET    | `/admin/audit-logs`                   | Admin · audit.view           |
| GET    | `/admin/permissions`                  | Admin · admins.manage        |
| GET    | `/admin/admins`                       | Admin · admins.manage        |
| POST   | `/admin/admins`                       | Admin · admins.manage        |
| PATCH  | `/admin/admins/:id`                   | Admin · admins.manage        |
| GET    | `/admin/users/verification-status?email=...` | Admin · admins.manage |
| POST   | `/admin/users/verify-email`            | Admin · admins.manage        |
| GET    | `/admin/categories`                   | Admin · content.manage       |
| GET    | `/admin/categories/:id`               | Admin · content.manage       |
| POST   | `/admin/categories`                   | Admin · content.manage       |
| PATCH  | `/admin/categories/:id`               | Admin · content.manage       |
| DELETE | `/admin/categories/:id`               | Admin · content.manage       |
| POST   | `/admin/categories/:id/image`         | Admin · content.manage       |
| GET    | `/admin/amenities`                    | Admin · content.manage       |
| GET    | `/admin/amenities/:id`                | Admin · content.manage       |
| POST   | `/admin/amenities`                    | Admin · content.manage       |
| PATCH  | `/admin/amenities/:id`                | Admin · content.manage       |
| DELETE | `/admin/amenities/:id`                | Admin · content.manage       |
| GET    | `/admin/cities`                       | Admin · content.manage       |
| GET    | `/admin/cities/:id`                   | Admin · content.manage       |
| POST   | `/admin/cities`                       | Admin · content.manage       |
| PATCH  | `/admin/cities/:id`                   | Admin · content.manage       |
| DELETE | `/admin/cities/:id`                   | Admin · content.manage       |
| POST   | `/admin/cities/:id/image`             | Admin · content.manage       |
| GET    | `/admin/banners`                      | Admin · content.manage       |
| GET    | `/admin/banners/:id`                  | Admin · content.manage       |
| POST   | `/admin/banners`                      | Admin · content.manage       |
| PATCH  | `/admin/banners/:id`                  | Admin · content.manage       |
| DELETE | `/admin/banners/:id`                  | Admin · content.manage       |
| POST   | `/admin/banners/:id/image`            | Admin · content.manage       |
| GET    | `/admin/faqs`                         | Admin · content.manage       |
| GET    | `/admin/faqs/:id`                     | Admin · content.manage       |
| POST   | `/admin/faqs`                         | Admin · content.manage       |
| PATCH  | `/admin/faqs/:id`                     | Admin · content.manage       |
| DELETE | `/admin/faqs/:id`                     | Admin · content.manage       |
| GET    | `/admin/cms-pages`                    | Admin · content.manage       |
| GET    | `/admin/cms-pages/:id`                | Admin · content.manage       |
| POST   | `/admin/cms-pages`                    | Admin · content.manage       |
| PATCH  | `/admin/cms-pages/:id`                | Admin · content.manage       |
| DELETE | `/admin/cms-pages/:id`                | Admin · content.manage       |
| GET    | `/admin/coupons`                      | Admin · coupons.manage       |
| GET    | `/admin/coupons/:id`                  | Admin · coupons.manage       |
| POST   | `/admin/coupons`                      | Admin · coupons.manage       |
| PATCH  | `/admin/coupons/:id`                  | Admin · coupons.manage       |
| DELETE | `/admin/coupons/:id`                  | Admin · coupons.manage       |

Manual email verification is limited to an existing customer/vendor account. First inspect with
`GET /api/v1/admin/users/verification-status?email=...`; then, if authorized, send
`POST /api/v1/admin/users/verify-email` with `{"email":"...","reason":"Identity reviewed by support"}`.
Both require `Authorization: Bearer <admin_access_token>` from an admin with `admins.manage`.
The action changes only `emailVerified`, is audit logged, and does not approve or alter vendor moderation.
