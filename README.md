# AutoDoc Secure

Vehicle maintenance and repair marketplace, secured for the CSE447 lab project (Fall 2026).

This is a secured version of [AutoDoc](https://github.com/as-aad/AutoDoc), an MIT-licensed project by the original contributors listed below. All encryption algorithms in `lib/security` are written from scratch. The only thing taken from Node.js is `randomBytes`, the operating system's random generator.

## Group members

CSE447, Section 02, Group 04

| Name | Student ID |
|------|------------|
| Sadman Sakib Abir | 22299265 |
| As-aad Chowdhury | 23101396 |
| Abdulla Noman Alin | 22201807 |

## Lab requirements

| Requirement | How it works | Code |
|---|---|---|
| Login and registration | Email and password, then a one-time code | `app/api/auth`, `lib/two-factor.ts` |
| Encrypt user information | Each field with **ECC** (ElGamal on P-256) | `lib/security/crypto/ecc.js`, `models/user.model.ts` |
| Hash and salt passwords | PBKDF2-HMAC-SHA256, 600,000 rounds, random salt | `lib/security/password.js` |
| Two-step authentication | Authenticator app codes (RFC 6238), each usable once | `lib/security/totp.js` |
| Key management | Generation, public key list, encrypted storage, rotation | `lib/security/keyManager.js`, admin page **Encryption Keys** |
| Create, view and edit posts and profiles | Repair requests are the posts. Encrypted on save, decrypted on load | `lib/db/sealed.ts`, `app/api/requests` |
| Critical data encrypted in the database | Requests, vehicles, quotes, bookings, messages, invoices, reviews and photos with **RSA-2048** (OAEP) | `lib/security/crypto/rsa.js` |
| MAC for integrity | HMAC-SHA256 on every encrypted value, and on roles, statuses and owners | `lib/security/crypto/hmac.js`, `lib/security/fieldCipher.js` |
| Only asymmetric encryption, two algorithms | ECC for people, RSA for posts. No symmetric cipher anywhere | `lib/security/crypto` |
| Role-based access control | Every API route names the roles that may use it, and checks who owns the record | `lib/auth.ts`, `lib/access.ts` |
| Secure sessions | Random token in an HttpOnly, SameSite cookie; only its hash is stored; tied to the tab and browser; short lifetime; replaced after the second step | `lib/security/sessions.js`, `lib/auth.ts` |

## Set up

You need Node.js 20 or newer and a **new, empty** PostgreSQL database, for example a free one at neon.tech.

```bash
npm install
cp .env.example .env     # then fill it in; the file explains each value
npm run master-key       # prints the MASTER_KEY line for .env
npm run dev              # http://localhost:3000
```

The tables are created at the first sign-in or registration. The administrator is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD` at the first sign-in, at `/admin/login`.

To deploy on Vercel, import the repository and add the same values under **Environment Variables**.

For a fuller site, sign in as the administrator and open **Sample Data**. One button adds invented customers, garages, mechanics and repairs, and another removes them.

## Tests

```bash
npm test                 # algorithms compared with OpenSSL and official test vectors
npm run test:e2e         # all requirements against a running server; use an empty TEST database
```

## Limits

- This is coursework, not audited cryptography. JavaScript BigInt arithmetic does not run in constant time, so a real product should use a reviewed library.
- The spare parts catalogue is public information and is stored unencrypted. Orders hold ids, quantities and prices, also unencrypted.
- Photos are shrunk to about 35 KB, because encrypting large files with RSA is slow.
- HMAC detects changed records, but not deleted ones or a whole record replaced by its own older version.
- Next.js 14 has published security issues that are fixed only in version 15. The image optimizer, where the most serious one is, is turned off. Upgrade before any real use, and do not host the site on a Windows server.
- Losing `MASTER_KEY` means losing all encrypted data.

## Original AutoDoc contributors

| Name | Student ID |
|------|------------|
| As-aad Chowdhury | 23101396 |
| Tanha Zaman | 23101199 |
| Nabil Mahmud | 24301576 |
| Ahmed Abu Nahiyan | 22201735 |


## Features

### 🔐 Authentication & User Management
- Role-based registration & login — **Customer**, **Mechanic**, **Garage Owner**
- Separate **Admin** login
- Independent sessions per browser tab (multi-login support)
- Editable profile with image upload
- Two-step login with an authenticator app

### 🚙 Vehicle Management
- Register and manage multiple vehicles per customer
- Update mileage and upload documents (registration, insurance, etc.)
- Full maintenance history per vehicle
- Maintenance & renewal reminders
- Personal vehicle dashboard with service/info panel

### 🏢 Garage & Mechanic Management *(Admin)*
- Create and manage garages
- Verify mechanic certifications
- Assign mechanics to garages
- Manage all customers, mechanics, and garages from one panel

### 🛠️ Service Requests & Booking
- Customers post repair requests with description + photos
- Garages submit competitive price quotes
- Customers compare quotes and book a garage or mechanic
- Booking history & status visible to all parties

### 🔧 Repair & Maintenance Tracking
- Before/after repair photo uploads by mechanics
- Real-time repair progress updates
- Digital invoices & warranty record generation
- Permanent, searchable service history per vehicle

### ⭐ Reviews & Reports
- Customers rate garages and mechanics post-service
- Vehicle health & maintenance reports
- Garage owners get booking & revenue analytics


## Tech stack

React, Next.js (pages and API routes, Node.js) and PostgreSQL.

## License

MIT. See [LICENSE](LICENSE).
