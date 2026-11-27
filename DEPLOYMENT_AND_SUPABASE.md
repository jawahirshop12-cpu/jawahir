# FashionFlow Pro — Supabase & Cloudflare Deployment Guide

This document describes how to deploy FashionFlow Pro to Cloudflare Pages and Supabase.

---

## 1. Database & Supabase Configuration

1. Create a Supabase project at [https://supabase.com](https://supabase.com).
2. Go to **SQL Editor** and run the script in `supabase/migrations/001_initial_schema.sql`.
   This creates:
   - `admin_users`, `website_settings`, `categories`, `products`, `orders`, and related tables.
   - The atomic `create_verified_order` function with row-locking (`FOR UPDATE`) to ensure inventory cannot be oversold.
   - Row Level Security (RLS) policies protecting customer PII while allowing public catalog reads.
   - The `fashion-assets` Supabase Storage bucket for product and hero images.

---

## 2. Environment Variables

Configure the following variables in Cloudflare Pages -> Settings -> Environment Variables or `.env`:

```ini
VITE_SUPABASE_URL="https://your-project.supabase.co"
VITE_SUPABASE_ANON_KEY="your-anon-public-key"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
ADMIN_BOOTSTRAP_USERNAME="jakaria"
ADMIN_BOOTSTRAP_PASSWORD="change-me-immediately"
```

---

## 3. Cloudflare Pages Deployment

1. Connect your repository to **Cloudflare Pages**.
2. Build Settings:
   - **Framework**: Vite
   - **Build Command**: `npm run build`
   - **Build Output Directory**: `dist`
3. Add the environment variables in the Cloudflare Pages settings.
4. Deploy the project.
