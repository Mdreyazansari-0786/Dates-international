# Testing

## Automated (runs locally, no credentials)

```bash
npm run mocks            # terminal 1
npm test                 # builds functions and runs the suite inside a fresh emulator
# or, with emulators already running:
npm run test:int
```

`functions/test/integration` (26 tests) runs against the real Auth, Firestore and Functions emulators, with the local Razorpay and Shiprocket **test doubles**. It covers:

- **Orders:** server-side pricing (client prices ignored), stock reservation, inventory movements, cart clearing, idempotent `createOrder`, and **no oversell under concurrent orders**.
- **Validation:** address validation, out-of-stock and quantity errors, and customer cancellation with restock.
- **Coupons:** minimum cart value, first-order-only, maximum-discount cap, per-customer limit; coupon usage is released when an unpaid order expires.
- **Razorpay:** a tampered signature is rejected, `verifyPayment` is idempotent, an invalid webhook signature gets 401, and payment expiry restocks. Reconciliation confirms a payment captured late. Admin refunds are capped at the refundable amount.
- **Shipping:** serviceability (local, metro and non-serviceable PINs; express refused where unavailable), plus shipment → AWB → label → pickup. The tracking webhook moves the order shipped → out for delivery → delivered and marks COD collected. A wrong webhook token gets 401.
- **Returns and reviews:** the returns → refund workflow, and review submission and moderation with rating recalculation.
- **Admin reports:** dashboard and sales report maths (gross, discounts, cancelled, refunds, each counted once).
- **Abandoned cart:** recovery is sent only with marketing consent and only once.
- **Other services:** chatbot order lookup (own orders only) and profile bootstrap.
- **Security rules:** customers cannot write orders, payments, stock or coupons, and cannot read other customers' orders or carts. Admins still cannot edit stock directly. Only the owner can grant admin. Unpublished products and pending reviews are hidden.

Also run `npm run typecheck` and `npm run build` before every deploy.

**What this does *not* prove:** the test doubles imitate Razorpay and Shiprocket from their public API docs. Behaviour against the real services (field names, error cases, webhook payload shapes, rate limits) must be verified with real test credentials using the checklist below.

## Manual pre-launch checklist (on the deployed site, Razorpay **test** mode)

### Account
- [ ] Register with email → verification email arrives → profile created with the name and consent choice
- [ ] Google sign-in (popup) on desktop and mobile
- [ ] Phone OTP sign-in (use a Firebase test number first, then a real number)
- [ ] Password reset email

### Browsing
- [ ] Homepage: the 3D hero loads on desktop; the fallback shows on a phone and with "reduce motion" enabled
- [ ] Filters, sort and pagination on Men, Women and Kids; search returns relevant products
- [ ] Product page: colour switch changes images, size stock is correct, PIN check is correct for a Ludhiana PIN, a metro PIN and a remote PIN

### Checkout and payments (Razorpay test mode)
- [ ] Coupon: valid code, expired code, below minimum, first-order-only on a second order
- [ ] Pay by **UPI** (test VPA `success@razorpay`) → confirmation page → email → order shows **Paid**
- [ ] Pay by **card** (Razorpay test card) including the 3-D Secure page
- [ ] Failed payment (`failure@razorpay`) → order shows **Payment failed**; retry from the order page works
- [ ] Close the Razorpay popup after paying (simulates a lost tab) → the webhook still confirms the order within a minute
- [ ] Leave an order unpaid for 30+ minutes → it expires and stock returns
- [ ] **COD** order below the limit; COD unavailable above the limit
- [ ] Razorpay dashboard → Webhooks shows 2xx deliveries

### Fulfilment (Shiprocket)
- [ ] Admin → order → Create shipment → AWB assigned → label PDF opens → pickup scheduled
- [ ] Shiprocket test webhook updates the order timeline; the customer gets the shipped email with tracking
- [ ] Cancel a shipment before pickup

### Post-purchase
- [ ] Customer cancels before dispatch → stock restored; an online payment is refunded from Admin → Refund
- [ ] Return request within the window → admin approves → picked up → received → refund processed → customer emails
- [ ] Review: submit → pending → approve in admin → appears on product with updated rating
- [ ] Printable invoice from Account → Orders

### Admin
- [ ] A non-admin account gets "no access" at `/admin`, and admin callables are refused
- [ ] Create a product with images and video, generate variants, set stock, publish, and see it on the storefront
- [ ] Inventory adjust shows up in the history; low-stock filter
- [ ] Reports: date ranges, daily/weekly/monthly views, CSV exports open correctly in Excel or Sheets
- [ ] Settings change (e.g. shipping fee) reflects in the checkout total
- [ ] Owner adds and removes an admin

### Non-functional
- [ ] Lighthouse mobile: Performance ≥ 80, Accessibility ≥ 95, SEO ≥ 95 on home and product pages
- [ ] Keyboard-only: navigate menu, add to bag, checkout
- [ ] `https://<domain>/sitemap.xml` and `/robots.txt` load; sharing a product link shows its image and title
