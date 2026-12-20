# E-Commerce-BE
Node BE for E-Commerce app

## Setup

Use Node.js 24 LTS (see `.nvmrc`), then run `npm ci` and `npm start`.
Run the automated tests with `npm test`. The payment tests mock MongoDB and
Razorpay; they do not verify a live payment.

## Authorization

Google login creates a session. Admin endpoints and inventory creation require
an authenticated user whose `isAdmin` field is `true`. Purchase and booking
history require a session: users can view their own records, while admins can
search other users and dates. Payment endpoints also require a session, and
recorded payments use the signed-in user's email. Frontend requests to these
endpoints must include credentials.

An initial admin must be provisioned directly in the database by a trusted
operator.

## Product images

Create a public-read Supabase Storage bucket. Set `SUPABASE_URL`,
`SUPABASE_SECRET_KEY` (a server-side secret or legacy service-role key), and
`SUPABASE_BUCKET` in the backend environment. Never expose the secret in the
frontend. Only backend admins can upload through `POST /item/image`; uploads
are limited to JPEG, PNG, and WebP files up to 5 MB. Do not grant public upload
access to the bucket. Deploy the backend before deploying the updated frontend.

Existing product image URLs are unchanged; migrate the Firebase files and update
their MongoDB URLs separately before removing access to the old bucket.

## Payments

Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the backend environment.
Use matching test or live credentials in the frontend's `REACT_APP_RAZOR_KEY`.
Rotate the previously exposed test secret in Razorpay; removing it from source
does not revoke it. Deploy the updated frontend and backend together.

The backend prices equipment from inventory, saves an order snapshot for the
signed-in user and checks the Razorpay signature and captured payment details
before recording success. Enable automatic capture in Razorpay: authorized but
uncaptured payments are not treated as successful. If prices change before
checkout, refresh and review the order.

Payment recording currently depends on the checkout callback reaching the
backend. If verification or recording fails after a charge, reconcile the order
in Razorpay and contact support rather than paying again. Automated webhook
reconciliation is not yet implemented.
