import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Category, Product, WebsiteSettings } from '../types';
import {
  mapSupabaseCategoryRow,
  mapSupabaseProductRow,
  mapSupabaseSettingsRow,
} from '../../server/defaults';

const rawUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseUrl = rawUrl.replace(/\/+$/, '').replace(/\.+$/, '');
const supabaseKey = String(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
).trim();

export const isSupabaseConfigured = (): boolean => {
  if (!supabaseUrl || !supabaseKey) return false;
  if (
    supabaseUrl.includes('your-project') ||
    supabaseUrl.includes('placeholder') ||
    supabaseKey.includes('placeholder') ||
    supabaseKey.length < 20
  ) {
    return false;
  }
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.hostname.toLowerCase().endsWith('.supabase')) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    'Supabase client environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) are missing.'
  );
}

// Reusable public read-only client (never uses service_role or secret keys)
export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

/**
 * Reads published products, categories, and storefront settings directly from Supabase
 * using RLS-protected public read access (VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY).
 */
export async function fetchPublicStorefrontFromSupabase(): Promise<{
  settings: WebsiteSettings | null;
  categories: Category[];
  products: Product[];
} | null> {
  if (!supabase) return null;

  const [settingsRes, categoriesRes, productsRes] = await Promise.all([
    supabase.from('website_settings').select('*').eq('id', 1).limit(1),
    supabase.from('categories').select('*').order('display_order', { ascending: true }),
    supabase
      .from('products')
      .select('*')
      .eq('published', true)
      .order('created_at', { ascending: false }),
  ]);

  if (settingsRes.error && categoriesRes.error && productsRes.error) {
    return null;
  }

  const settingsRows = settingsRes.data || [];
  const categoryRows = categoriesRes.data || [];
  const productRows = productsRes.data || [];

  if (settingsRows.length === 0 && categoryRows.length === 0 && productRows.length === 0) {
    return null;
  }

  return {
    settings: settingsRows[0] ? mapSupabaseSettingsRow(settingsRows[0]) : null,
    categories: categoryRows.map(mapSupabaseCategoryRow),
    products: productRows.map(mapSupabaseProductRow),
  };
}

/**
 * Live server-side test of Supabase connection, database tables, and storage mode
 */
export async function testSupabaseConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  message: string;
  hasTables: boolean;
  storageMode?: 'supabase' | 'memory';
}> {
  const start = performance.now();
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
    });
    const data = await res.json();
    const latencyMs =
      typeof data.latencyMs === 'number' && data.latencyMs > 0
        ? data.latencyMs
        : Math.round(performance.now() - start);

    return {
      connected: Boolean(data.connected),
      latencyMs,
      message: String(data.message || 'Checked backend database connectivity.'),
      hasTables: Boolean(data.hasTables),
      storageMode: data.storageMode,
    };
  } catch (err: any) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      connected: false,
      latencyMs,
      message: `Backend connection check failed: ${err?.message || 'Network error'}`,
      hasTables: false,
    };
  }
}
