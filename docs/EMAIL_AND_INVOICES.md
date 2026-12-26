# Emails and tax invoices

How customers get their order emails and their GST tax invoice (a PDF), and how to send them from a Gmail account.

## What is sent, and when

| When | To | What |
| --- | --- | --- |
| Order confirmed (paid online, or Cash on Delivery confirmed) | Customer | Order confirmation with the items and total |
| Order confirmed | `ADMIN_ALERT_EMAIL` (if set) | New-order alert |
| Packed, shipped (with courier and AWB), out for delivery, delivered, cancelled, returned to origin | Customer | Status update |
| **Shipped** (or straight to out for delivery / delivered) | Customer | **Tax invoice email with the invoice PDF attached** (once per order) |
| Every refund (started, sent) | Customer | Refund email with the amount |
| Admin presses **Email invoice** on an order | Customer | The tax invoice PDF, again if it was sent before |

Why the invoice goes out when the order ships: GST wants the invoice issued no later than when the goods leave, and an order that is cancelled before dispatch then never gets an invoice (cancelling an invoiced order would need a credit note, which the site does not make yet).

The invoice is only issued once the business details in **Admin → Settings → Invoice & business details** are complete and confirmed. Until then nothing is emailed; the order page in the admin panel says so.

### In the admin panel (Admin → Orders → an order → Tax invoice)
- **Email invoice**: emails the PDF to the order's email address now. The list above the buttons shows every invoice email for the order: *Emailed*, *Not sent* (email is switched off) or *Not delivered* (with the reason).
- **Download PDF**: the same PDF, to print or to attach somewhere yourself.
- **WhatsApp**: opens WhatsApp (app or WhatsApp Web) with a chat to the customer's mobile number and a ready message: the invoice number, order number, total and the link to the invoice page (the customer signs in to open it). Press send yourself. WhatsApp links cannot attach files, so to send the PDF itself, download it first and attach it in the chat.

Customers can also open **My orders → the order → Invoice** and press **Download PDF** (or **Print**).

## Send from Gmail (works on your PC now, and later on Blaze)

You need a Gmail account for the store. A separate account just for the shop is best, because customers see its address as the sender and their replies go there.

### 1. Make a Gmail App Password (once)
Google does not let websites use your normal Gmail password. It gives you a 16-letter **App Password** instead.

1. Sign in to the store's Gmail account in your browser.
2. Open **myaccount.google.com → Security** and turn on **2-Step Verification** (App Passwords only exist with it on).
3. Open **myaccount.google.com/apppasswords**. For the app name type `DATES website`, then press **Create**.
4. Google shows 16 letters in four groups, like `abcd efgh ijkl mnop`. Keep the window open for step 3 below. Never paste this password into a chat, an email, the frontend or a commit.

### 2. Tell the backend to use Gmail
In VS Code, open your parameters file (it already exists from the Spark setup; it has your project id in its name):

```powershell
code backend\functions\.env.<your-project-id>
```

Change the `EMAIL_PROVIDER=log` line and add the Gmail address, so these lines read:

```
EMAIL_PROVIDER=smtp
SMTP_USER=yourstore@gmail.com
EMAIL_FROM=DATES <yourstore@gmail.com>
ADMIN_ALERT_EMAIL=yourstore@gmail.com
```

`ADMIN_ALERT_EMAIL` is where new-order alerts and customer support messages go; it can be any inbox. Save the file.

### 3. Put the App Password in the secrets file
```powershell
code backend\functions\.secret.local
```

Find the `EMAIL_API_KEY=` line and put the 16 letters after the `=`, without spaces:

```
EMAIL_API_KEY=abcdefghijklmnop
```

Save. This file is git-ignored, so it never goes to GitHub.

### 4. Restart and test
1. Stop the backend (Ctrl+C in its terminal) and start it again:
   ```powershell
   npm run backend:local
   ```
2. Near the top it should say `✓ Email: sent through smtp.gmail.com as yourstore@gmail.com (password not shown)`. A `!` line instead tells you what is wrong.
3. Place a Cash on Delivery order on the site with your own email. The order confirmation arrives within about a minute.
4. In **Admin → Orders → that order → Tax invoice**, press **Email invoice**. The invoice PDF arrives in your inbox. The list in the panel shows *Emailed*.
5. Move the order to **Shipped** (Update status): about a minute later the customer gets the shipped email. The invoice is not sent twice: the panel already lists it.

On your PC the backend checks for new order changes **once a minute** (Firestore triggers only run on Blaze), and only for changes made **after it started**. Orders changed while it was not running get no automatic email; use **Email invoice** for those.

### Gmail limits
- Google lets a normal Gmail account send about **500 emails a day** (Google Workspace: about 2,000). That is plenty for a boutique, but use a proper email service before large marketing sends.
- Some customers' mail apps may put the first emails in spam until they mark them as "Not spam". A sending domain of your own (with Google Workspace or Resend, below) gives the best delivery.

### If it does not work
| What you see | What to do |
| --- | --- |
| Panel: *Not sent — email sending is off* | `EMAIL_PROVIDER` is still `log`. Step 2, then restart. |
| Panel: *Not delivered — Invalid login* or `535` | The App Password is wrong, or it is your normal password. Make a new App Password (step 1) and paste it again (step 3). Restart. |
| Panel: *Not sent — SMTP_USER or the EMAIL_API_KEY password is not configured* | One of the two lines is empty. Steps 2 and 3. |
| Toast: *The invoice cannot be issued yet* | Finish and confirm Admin → Settings → Invoice & business details. |
| No email after placing an order on your PC | Is `npm run backend:local` still running? Look in its terminal for a line starting `email failed` or `email sent`. |

## When the site is live (Blaze)
Everything above works the same, and emails go out within seconds (Firestore triggers):

1. Put the same lines in `backend/functions/.env.<your-project-id>` (they are deployed with the functions).
2. Store the App Password in Secret Manager instead of the file:
   ```powershell
   npx firebase functions:secrets:set EMAIL_API_KEY
   ```
   Paste the 16 letters when asked, then deploy the functions.
3. Set `SITE_URL` to the real domain, so the links in the emails point to the live site.

**Alternative: Resend** (better delivery, your own domain as sender, e.g. `orders@yourdomain.in`): create a Resend account, verify your domain (DNS records), set `EMAIL_PROVIDER=resend` and `EMAIL_FROM=DATES <orders@yourdomain.in>`, and store the Resend API key as `EMAIL_API_KEY`. Attachments (the invoice PDF) work the same way.

## Automatic SMS or WhatsApp messages (not built yet)
Sending to a mobile number automatically needs a paid provider account, so it is not switched on:

- **WhatsApp (automatic)**: the WhatsApp Business Platform (Meta Cloud API, directly or through a provider such as Gupshup, Interakt or AiSensy). Needs a Meta Business account, a phone number for the store, message templates approved by Meta, and a small charge per message. It can send the invoice PDF itself.
- **SMS in India**: every business SMS must be registered on the DLT system (TRAI): register the business as a sender, get a sender ID (like `DATESI`) and approve each message template, then use a provider such as MSG91 or Fast2SMS. SMS cannot carry a PDF, only a link.

When you have one of these accounts, the code has a place for it: `backend/functions/src/lib/email.ts` (the `MessageProvider` interface), and every message is already logged in the `notifications` collection. Until then, the **WhatsApp** button on the order page is the quick way to reach a customer's mobile number.
