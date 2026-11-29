# FashionFlow Pro — Cloudflare Workers & Supabase Deployment Guide

FashionFlow Pro uses a unified **React + Vite** frontend paired with a **Cloudflare Worker (`/api/*`) + Supabase PostgreSQL/Storage** backend so every admin edit, product update, image upload, setting change, and customer order persists in a shared database visible to all visitors immediately without redeploying the site.

---

## 1. Supabase Database & Storage Setup

1. Open your Supabase project at [https://supabase.com](https://supabase.com).
2. Open **SQL Editor -> New query**:
   - **If you already created `categories`, `products`, or `orders` tables** (for example with `bigint` IDs): run **`supabase/migrations/003_sync_existing_tables_and_rls.sql`**. It creates only the missing tables (`admin_users`, `website_settings`, `order_items`), adds only missing columns to your existing tables, enables Row Level Security (RLS), sets up the strict security policies, installs the atomic `create_verified_order` RPC, and seeds initial data.
   - **If your database is completely empty**: run `001_initial_schema.sql`, then `002_production_security_and_delivery.sql` (or run `003_sync_existing_tables_and_rls.sql` directly).
3. Verify in **Storage -> Buckets** that `fashion-assets` is present and public (`5 MB` limit; JPEG, PNG, WEBP, AVIF).

---

## 2. Environment Variables: Build-Time vs. Runtime

Cloudflare Workers separates **Build Variables** (baked into static Vite JS bundles during `npm run build`) from **Runtime Worker Secrets** (available inside `worker.ts` at request time). You must configure **both**:

### A. Vite Build Variables (Cloudflare Workers -> Settings -> Build -> Build variables, and local `.env`)
- `VITE_SUPABASE_URL` — Your Supabase Project URL (`https://<project-ref>.supabase.co`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase public Publishable Key (`sb_publishable_...` or `anon` key)

*(Never place `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*` variables or build variables.)*

### B. Runtime Worker Secrets (Cloudflare Workers -> Settings -> Variables and Secrets -> Encrypt)
- `SUPABASE_URL` — Same Supabase Project URL (`https://<project-ref>.supabase.co`)
- `SUPABASE_SECRET_KEY` *(or `SUPABASE_SERVICE_ROLE_KEY`)* — Your Supabase Secret Key (`sb_secret_...` or `service_role` key; server/Worker only)
- `ADMIN_SESSION_SECRET` — A random 64+ character hex string used to sign admin Bearer tokens
- `ADMIN_BOOTSTRAP_USERNAME` *(optional)* — Initial administrator username
- `ADMIN_BOOTSTRAP_PASSWORD` *(optional)* — Initial administrator password (if omitted, `?admin=1` prompts you to create your admin login once)

---

## 3. Cloudflare Workers Build & Deploy Settings

- **Wrangler Config**: `wrangler.jsonc` (`"main": "./worker.ts"`, `"assets": { "directory": "./dist", "binding": "ASSETS", "not_found_handling": "single-page-application", "run_worker_first": ["/api/*"] }`)
- **Build Command**: `bun run build` (or `npm run build`)
- **Deploy Command**: `npx wrangler deploy`
- **Cache Rules**: `public/_headers` and `worker.ts` enforce `Cache-Control: no-store, no-cache, must-revalidate` on `/`, `/index.html`, and `/api/*`, and `public, max-age=31536000, immutable` on `/assets/*` so catalog edits and new deployments reach all visitors immediately.
