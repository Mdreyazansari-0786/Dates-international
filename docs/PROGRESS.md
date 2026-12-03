# Progress

Legend: ✅ done and tested locally · 🧪 done, verified only against local test doubles · ⏳ waiting on owner input

| Module | Status | Notes |
| --- | --- | --- |
| Project setup, docs, env examples | ✅ | `README.md`, `docs/*`, `web/.env.example`, `functions/secret.local.example` |
| Brand assets | ✅ | DATES logo on every product image; generated demo catalogue imagery |
| Firestore data model, rules, indexes | ✅ | Rules covered by the integration suite |
| Storefront: home (14 sections), 3D hero + fallback | ✅ | |
| Catalogue, filters, sort, search, product page | ✅ | Client-side search (see limitations) |
| Bag, wishlist, coupons | ✅ | Guest bag merges into the account at sign-in |
| Auth: email, Google, phone OTP | ✅ / ⏳ | Email tested on the emulator; Google and phone need the real project |
| Checkout + server pricing + stock reservation | ✅ | Idempotent, oversell-safe |
| Razorpay payments, webhook, expiry, reconciliation, refunds | 🧪 | Needs Razorpay test keys |
| Cash on delivery | ✅ | Limit and fee from settings; courier COD availability respected |
| Shiprocket serviceability, shipments, labels, pickup, tracking | 🧪 | Needs Shiprocket API user |
| Order tracking, account area, invoices | ✅ | GSTIN pending |
| Returns and refunds workflow | ✅ / 🧪 | Razorpay refunds need real keys |
| Emails (transactional, abandoned cart, admin alerts) | 🧪 | Logged locally; needs a Resend key and domain |
| Reviews with moderation | ✅ | Verified-purchase badge |
| Support chatbot + contact form + admin inbox | ✅ | Rule-based |
| Admin: dashboard, orders, products, categories, inventory, coupons, reviews, customers, returns, reports + CSV, support, settings, team | ✅ | |
| SEO: meta, JSON-LD, server-rendered product meta, sitemap, robots | ✅ | Needs the production domain |
| Deployment | ⏳ | Needs a Firebase project and credentials |
