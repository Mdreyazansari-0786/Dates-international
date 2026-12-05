# DATES frontend

The storefront and the admin panel (`/admin`): React 19, TypeScript, Tailwind CSS 4, React Router 7, built with Vite.

| Path | What it is |
| --- | --- |
| `src/pages/` | Storefront pages, account area, help pages |
| `src/admin/` | Admin panel (loaded only when you open `/admin`) |
| `src/hero/`, `src/stage/` | Homepage campaign film and the 3D campaign stage |
| `src/components/`, `src/context/` | Shared UI, cart, auth and toast state |
| `src/lib/` | Firebase client (`firebase.ts`, `env.ts`), callable API wrappers (`api.ts`), Razorpay Checkout (`razorpay.ts`) |
| `src/config/imageAssets.ts` | Every fixed image slot on the site (hero poster, category tiles, campaign photos) |
| `public/` | Served as-is: optimised photos (`images/`), the hero film (`videos/`), logos (`brand/`) |
| `assets-src/` | Photo originals and `sources.json`, the input of `npm run images:optimise`, plus `brand/` logo sources |
| `scripts/` | `optimise-images.mjs` (AVIF/WebP/JPEG at 480–1600 px) and `build-wordmark.mjs` (3D wordmark outlines) |

## Configuration (`frontend/.env.local`)

Pick one template and copy it to `frontend/.env.local`:

| Template | Use it for |
| --- | --- |
| `.env.example` | Offline development against the Firebase emulators and demo data (`npm run emulators:fresh`, `npm run mocks`, `npm run seed`) |
| `.env.spark.example` | Your real Firebase project on the free Spark plan, with the backend on your computer (`npm run backend:local`). Step-by-step: [backend/README.md](../backend/README.md) |

Every `VITE_` value is shipped to visitors' browsers. Only public identifiers belong here, never a key secret.

## Commands (run from the repository root)

```bash
npm run dev          # http://localhost:5173
npm run typecheck
npm run build        # builds the backend bundle and frontend/dist
```
