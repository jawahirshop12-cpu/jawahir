# FashionFlow Pro — Fashion Storefront & Supabase Integration Guide

FashionFlow Pro is a modern fashion and apparel storefront built with React 19, Vite, Tailwind CSS, and a resilient dual-layer data architecture (real-time Supabase cloud synchronization with instant offline fallback).

---

## 1. Architectural Overview

- **Frontend**: React 19 SPA running on Vite (port 3000) with Tailwind CSS typography and design tokens.
- **Database**: PostgreSQL on Supabase with Row Level Security (RLS) policies and transactional atomic order processing.
- **Resilient Fallback**: If Supabase credentials are not configured or the network is unavailable, the application operates via an atomic, validated local store in browser storage, ensuring uninterrupted browsing and checkout testing.
- **Security & RBAC**: Secret keys (service role keys) and admin secrets are strictly excluded from frontend code. Authentication uses client-safe anonymous keys, Row Level Security, and secure session management.

---

## 2. Environment Variables Setup

Copy `.env.example` to `.env` in your workspace root:

```bash
cp .env.example .env
```

Set the following variables in `.env`:

```env
# Required for Supabase client connection (Find in Supabase Dashboard -> Project Settings -> API)
VITE_SUPABASE_URL="https://your-project-id.supabase.co"
VITE_SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

> **Security Guarantee**: Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are read by client-side code. Never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend bundles.

---

## 3. Supabase Database Migration & Setup Steps

Follow these step-by-step instructions to set up your Supabase project:

### Step 1: Create a Supabase Project
1. Log in to [supabase.com](https://supabase.com) and click **New Project**.
2. Name your project (e.g., `fashionflow-pro`) and choose a strong database password and preferred region.

### Step 2: Execute the SQL Migration
1. In your Supabase Dashboard, navigate to **SQL Editor** (the terminal icon on the left navigation bar).
2. Click **New query**.
3. Open the file `supabase/migrations/001_initial_schema.sql` from this repository (or copy it directly from the **Supabase & Database** tab in the FashionFlow Pro Admin Console).
4. Paste the entire SQL script into the query editor and click **Run**.
5. This creates:
   - `public.website_settings` — Storefront headlines, hero images, delivery fee settings.
   - `public.categories` — Category hierarchy, slugs, and display order.
   - `public.products` — Catalog garments, sizes, colors, inventory stock, and prices.
   - `public.orders` — Verified customer orders with status history.
   - `public.order_items` — Relational line items.
   - `public.create_verified_order(...)` — PL/pgSQL function that locks inventory rows (`FOR UPDATE`), validates prices against the database, deducts stock atomically, and records verified orders.
   - Row Level Security (RLS) policies on all tables.

### Step 3: Configure Cloud Storage for Images
1. In your Supabase Dashboard, go to **Storage**.
2. Click **New Bucket**.
3. Set the bucket name to: `fashion-assets`.
4. Toggle **Public bucket** to `ON` (so product and hero images can be loaded by customers).
5. Click **Save**.

### Step 4: Connect & Test
1. Add your `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env`.
2. Open the FashionFlow Pro Admin Console (via the lock icon in the footer).
3. Open the **Supabase & Database** tab.
4. Click **Test Connection** — you will see a green confirmation with round-trip latency.

---

## 4. Buy Now & Checkout Behavior

The checkout experience fulfills all enterprise fashion e-commerce requirements:

1. **Dedicated Checkout in New Tab**: Clicking **Buy Now** on any product card or details modal attempts to open the dedicated checkout in a new browser tab with product, size, color, and quantity parameters safely passed in the URL.
2. **Popup Blocker Graceful Recovery**: If your browser or iframe sandbox blocks popups, the application immediately navigates to dedicated checkout right inside the current tab and displays an informational banner.
3. **Price & Stock Validation**: Prices, discounts, and inventory counts are never trusted from the client. The system validates all items against live database records before accepting the order.
4. **Duplicate Submission Protection**: Each checkout session generates a unique idempotency key to prevent accidental double orders.
5. **Express Testing**: The checkout form features a 1-click **Fill Sample Details** button and pre-filled demo info for instantaneous purchase verification.
6. **Order Receipt & Tracking**: Every placed order receives a unique reference number (e.g., `FFP-2026-1001`), an itemized receipt, stock reservation confirmation, and can be tracked using the **Track Order Receipt** tool in the footer.

---

## 5. Admin Console Management

- **Access**: Click the discreet lock icon at the bottom of the footer or visit `?admin=1`.
- **Initial Bootstrap Credentials**: No credentials are committed to this repository. Set `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` as Worker/server secrets, or create the first administrator via the one-time setup screen shown when `public.admin_users` is empty.
- **Capabilities**:
  - **Overview**: Real sales vs. demo sample orders, low-stock alerts, fulfillment KPIs.
  - **Products**: Add, edit, publish/unpublish, manage sizes & hex colors, upload images, delete garments.
  - **Categories**: Create categories, adjust display ordering, safe delete with product reassignment.
  - **Orders**: View all orders, update fulfillment statuses (Pending, Confirmed, Processing, Shipped, Delivered, Cancelled) with automatic inventory restoration upon cancellation.
  - **Website Settings**: Change hero backdrop image, scrim opacity, headlines, CTA buttons, delivery fees, and contact info.
  - **Supabase & Database**: Live connection health checker, 1-click SQL migration copy, and catalog data exporter.
  - **Security**: Change admin credentials and update administrator access.

---

## 6. Development & Deployment

```bash
# Install dependencies
npm install

# Start full-stack development server on port 3000
npm run dev

# Lint for TypeScript errors
npm run lint

# Production build
npm run build
```
