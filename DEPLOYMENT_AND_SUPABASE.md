# FashionFlow Pro — Cloudflare Workers & Supabase Deployment Guide

FashionFlow Pro uses a unified **React + Vite** frontend paired with **Supabase (PostgreSQL + Storage)** and **Cloudflare Workers (`worker.ts`)** so every admin edit, product update, image upload, setting change, credential update, and customer order persists in one shared database visible to all visitors and devices immediately.

---

## 1. Supabase Database & Storage Setup

1. Open your Supabase project at [https://supabase.com](https://supabase.com).
2. Open **SQL Editor -> New query** and run:
   - **`supabase/migrations/003_sync_existing_tables_and_rls.sql`** (creates any missing tables/columns safely without deleting data)
   - **`supabase/migrations/004_supabase_auth_and_rls_hardening.sql`** (enables strict Row Level Security, `customer_profiles`, atomic checkout, and `lookup_order_status`)
   - **`supabase/migrations/005_restore_username_auth.sql`** (preserves existing `public.admin_users` accounts and enables server-verified `admin_sessions` for username & password login across devices)
3. Verify in **Storage -> Buckets** that `fashion-assets` exists and is public (`5 MB` limit; JPEG, PNG, WEBP, AVIF).

---

## 2. Username & Password Administrator Login

1. **Existing Admin Accounts**: Your existing account(s) in `public.admin_users` (`username` and `password_hash`) remain intact and work directly at `https://your-site.com/?admin=1` across all browsers and devices.
2. **First-Run Setup (New Empty Database Only)**: If `public.admin_users` has zero administrator rows, the login portal automatically presents **Initial Administrator Setup** (or seeds `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` if configured in Worker Secrets). Once an admin exists, public setup is locked (`HTTP 409`).
3. **Credential Updates Across Devices**: Updating your username or password inside **Admin Console -> Security & Access** saves immediately to `public.admin_users` in Supabase PostgreSQL so every device reflects the change right away.

---

## 3. Environment Variables: Vite Build-Time vs. Cloudflare Worker Runtime

Cloudflare Workers separates **Build Variables** (baked into static Vite JS bundles during `npm run build`) from **Runtime Worker Secrets** (available inside `worker.ts` at request time).

### A. Vite Build Variables (Cloudflare Workers -> Settings -> Build -> Build variables, and local `.env`)
- `VITE_SUPABASE_URL` — Your Supabase Project URL (`https://<project-ref>.supabase.co`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase public Publishable Key (`sb_publishable_...` or `anon` key)

*(Never place `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `VITE_*` variables or build variables.)*

### B. Runtime Worker Variables & Secrets (Cloudflare Workers -> Settings -> Variables and Secrets)
- `SUPABASE_URL` — Same Supabase Project URL (`https://<project-ref>.supabase.co`)
- `SUPABASE_PUBLISHABLE_KEY` — Same public Publishable Key
- `SUPABASE_SERVICE_ROLE_KEY` *(optional encrypted secret)* — Server-only secret key for direct REST/Storage operations
- `ADMIN_SESSION_SECRET` *(optional encrypted secret, min 16 chars)* — Secret key for HMAC session tokens

---

## 4. Cloudflare Workers Build & Deploy Settings

- **Wrangler Config**: `wrangler.jsonc` (`"main": "./worker.ts"`, `"assets": { "directory": "./dist", "binding": "ASSETS", "not_found_handling": "single-page-application", "run_worker_first": ["/api/*"] }`)
- **Build Command**: `npm run build`
- **Deploy Command**: `npx wrangler deploy`
- **Cache Rules**: `public/_headers` and `worker.ts` enforce `Cache-Control: no-store, no-cache, must-revalidate` on `/`, `/index.html`, and `/api/*`, and `public, max-age=31536000, immutable` on `/assets/*` so catalog edits and new deployments reach all visitors immediately.
