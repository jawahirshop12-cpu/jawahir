import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { Category, Order, Product, WebsiteSettings } from '../types';
import {
  mapSupabaseCategoryRow,
  mapSupabaseOrderRow,
  mapSupabaseProductRow,
  mapSupabaseSettingsRow,
} from '../../server/defaults';

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '').replace(/\.+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname.toLowerCase().endsWith('.supabase')) {
      parsed.hostname = `${parsed.hostname}.co`;
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed URL
  }
  return cleaned;
}

const rawUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const envSupabaseUrl = normalizeSupabaseUrl(rawUrl);
const envSupabaseKey = String(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
).trim();

function isValidSupabaseConfig(url: string, key: string): boolean {
  if (!url || !key) return false;
  if (
    url.includes('your-project') ||
    url.includes('placeholder') ||
    key.includes('placeholder') ||
    key.startsWith('sb_secret_') ||
    key.length < 20
  ) {
    return false;
  }
  try {
    const parsed = new URL(url);
    if (parsed.hostname.toLowerCase().endsWith('.supabase')) return false;
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = (): boolean =>
  isValidSupabaseConfig(envSupabaseUrl, envSupabaseKey);

function buildClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

// Reusable browser Supabase client (uses public publishable/anon key only; never service_role)
let runtimeClient: SupabaseClient | null = isSupabaseConfigured()
  ? buildClient(envSupabaseUrl, envSupabaseKey)
  : null;
let runtimeUrl = isSupabaseConfigured() ? envSupabaseUrl : '';
let runtimeKey = isSupabaseConfigured() ? envSupabaseKey : '';

export const supabase: SupabaseClient | null = runtimeClient;

export function getActiveSupabaseClient(): SupabaseClient | null {
  return runtimeClient;
}

export function getActiveSupabaseUrl(): string {
  return runtimeUrl;
}

export function getActiveSupabaseKey(): string {
  return runtimeKey;
}

let publicConfigProbeDone = false;

/**
 * Ensures a configured Supabase browser client exists.
 * Uses Vite build-time VITE_SUPABASE_* variables first, and if omitted at build time,
 * safely retrieves only the public URL + publishable key from /api/public-config when a backend exists.
 */
export async function ensureSupabaseClientAsync(): Promise<SupabaseClient | null> {
  if (runtimeClient) return runtimeClient;
  if (publicConfigProbeDone) return null;

  publicConfigProbeDone = true;
  try {
    const res = await fetch('/api/public-config', { method: 'GET', cache: 'no-store' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !contentType.includes('application/json')) return null;

    const data = (await res.json()) as {
      supabaseUrl?: string;
      supabasePublishableKey?: string;
    };
    const u = normalizeSupabaseUrl(String(data?.supabaseUrl || ''));
    const k = String(data?.supabasePublishableKey || '').trim();
    if (isValidSupabaseConfig(u, k)) {
      runtimeUrl = u;
      runtimeKey = k;
      runtimeClient = buildClient(u, k);
      return runtimeClient;
    }
  } catch {
    // ignore network failure here; caller surfaces friendly setup message
  }
  return null;
}

export async function getActiveSupabaseConfig(): Promise<{ url: string; key: string } | null> {
  await ensureSupabaseClientAsync();
  if (runtimeUrl && runtimeKey && isValidSupabaseConfig(runtimeUrl, runtimeKey)) {
    return { url: runtimeUrl, key: runtimeKey };
  }
  return null;
}

export async function requireSupabaseClient(): Promise<SupabaseClient> {
  const client = await ensureSupabaseClientAsync();
  if (!client) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your environment and rebuild.'
    );
  }
  return client;
}

export async function getSupabaseSession(): Promise<Session | null> {
  const client = await ensureSupabaseClientAsync();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data?.session || null;
}

export interface VerifiedAdminProfile {
  isAdmin: boolean;
  id?: string;
  email: string;
  username: string;
  role: 'admin' | 'super_admin';
  mustChangePassword: boolean;
}

export async function fetchVerifiedAdminProfile(
  client: SupabaseClient
): Promise<VerifiedAdminProfile | null> {
  const { data: userRes, error: userErr } = await client.auth.getUser();
  if (userErr || !userRes?.user) return null;

  const { data, error } = await client.rpc('get_my_admin_profile');
  if (error) {
    throw new Error(
      error.message.includes('get_my_admin_profile')
        ? 'Database migration 004 is required in Supabase SQL Editor to verify administrator roles.'
        : error.message
    );
  }

  if (!data || !data.isAdmin) {
    return null;
  }

  return {
    isAdmin: true,
    id: data.id ? String(data.id) : undefined,
    email: String(data.email || userRes.user.email || ''),
    username: String(
      data.username ||
        userRes.user.user_metadata?.display_name ||
        userRes.user.email?.split('@')[0] ||
        'Admin'
    ),
    role: data.role === 'super_admin' ? 'super_admin' : 'admin',
    mustChangePassword: Boolean(data.mustChangePassword),
  };
}

export async function adminSignInWithSupabase(
  emailInput: string,
  passwordInput: string
): Promise<{
  success: boolean;
  profile?: VerifiedAdminProfile;
  error?: string;
}> {
  try {
    const client = await requireSupabaseClient();
    const email = emailInput.trim();
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password: passwordInput,
    });
    if (error || !data.session) {
      return {
        success: false,
        error: error?.message || 'Invalid administrator email or password.',
      };
    }

    const profile = await fetchVerifiedAdminProfile(client);
    if (!profile) {
      await client.auth.signOut();
      return {
        success: false,
        error:
          'Access denied: this Supabase user is not registered in public.admin_users. Only authorized administrators may access this console.',
      };
    }

    return { success: true, profile };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to sign in with Supabase Auth.',
    };
  }
}

export async function restoreAdminSession(): Promise<{
  authenticated: boolean;
  profile?: VerifiedAdminProfile;
  error?: string;
}> {
  try {
    const client = await ensureSupabaseClientAsync();
    if (!client) return { authenticated: false };

    const { data } = await client.auth.getSession();
    if (!data?.session) return { authenticated: false };

    const profile = await fetchVerifiedAdminProfile(client);
    if (!profile) return { authenticated: false };

    return { authenticated: true, profile };
  } catch (err: any) {
    return { authenticated: false, error: err?.message };
  }
}

export async function updateAdminAccountCredentials(params: {
  currentPassword: string;
  newPassword?: string;
  newDisplayName?: string;
}): Promise<{
  success: boolean;
  profile?: VerifiedAdminProfile;
  error?: string;
}> {
  try {
    const client = await requireSupabaseClient();
    const { data: userData, error: userErr } = await client.auth.getUser();
    const email = userData?.user?.email;
    if (userErr || !email) {
      return { success: false, error: 'Active Supabase session not found. Please sign in again.' };
    }

    // Re-authenticate current password before allowing credential changes
    const { error: reauthErr } = await client.auth.signInWithPassword({
      email,
      password: params.currentPassword,
    });
    if (reauthErr) {
      return { success: false, error: 'Current password is incorrect.' };
    }

    const cleanName = (params.newDisplayName || '').trim();
    const cleanNewPass = (params.newPassword || '').trim();

    if (!cleanNewPass && !cleanName) {
      return { success: false, error: 'Enter a new display name or new password to update.' };
    }
    if (cleanNewPass && cleanNewPass.length < 8) {
      return { success: false, error: 'New password must be at least 8 characters long.' };
    }

    const authUpdatePayload: {
      password?: string;
      data?: Record<string, unknown>;
    } = {};
    if (cleanNewPass) authUpdatePayload.password = cleanNewPass;
    if (cleanName) authUpdatePayload.data = { display_name: cleanName };

    if (Object.keys(authUpdatePayload).length > 0) {
      const { error: updateAuthErr } = await client.auth.updateUser(authUpdatePayload);
      if (updateAuthErr) {
        return { success: false, error: updateAuthErr.message };
      }
    }

    if (cleanName) {
      const { error: rpcErr } = await client.rpc('update_my_admin_profile', {
        p_username: cleanName,
      });
      if (rpcErr) {
        return { success: false, error: rpcErr.message };
      }
    }

    const refreshed = await fetchVerifiedAdminProfile(client);
    return {
      success: true,
      profile: refreshed || undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to update administrator account.',
    };
  }
}

export async function signOutSupabaseAccount(): Promise<void> {
  const client = await ensureSupabaseClientAsync();
  if (client) {
    await client.auth.signOut();
  }
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  defaultAddress: string;
  city: string;
  postalCode: string;
}

export async function getCurrentCustomerProfile(): Promise<CustomerProfile | null> {
  const client = await ensureSupabaseClientAsync();
  if (!client) return null;
  const { data: userData } = await client.auth.getUser();
  const user = userData?.user;
  if (!user) return null;

  const { data, error } = await client
    .from('customer_profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error || !data) {
    return {
      id: user.id,
      fullName: String(user.user_metadata?.full_name || ''),
      phone: '',
      email: String(user.email || ''),
      defaultAddress: '',
      city: '',
      postalCode: '',
    };
  }

  return {
    id: String(data.id),
    fullName: String(data.full_name || ''),
    phone: String(data.phone || ''),
    email: String(data.email || user.email || ''),
    defaultAddress: String(data.default_address || ''),
    city: String(data.city || ''),
    postalCode: String(data.postal_code || ''),
  };
}

export async function upsertCustomerProfile(
  profile: Omit<CustomerProfile, 'id'>
): Promise<void> {
  const client = await ensureSupabaseClientAsync();
  if (!client) return;
  const { data: userData } = await client.auth.getUser();
  const user = userData?.user;
  if (!user) return;

  try {
    await client.from('customer_profiles').upsert(
      {
        id: user.id,
        full_name: profile.fullName.trim(),
        phone: profile.phone.trim(),
        email: (profile.email || user.email || '').trim(),
        default_address: profile.defaultAddress.trim(),
        city: profile.city.trim(),
        postal_code: profile.postalCode.trim(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Ignore if migration 004 customer_profiles table is not yet installed
  }
}

export async function fetchMyCustomerOrders(): Promise<Order[]> {
  const client = await ensureSupabaseClientAsync();
  if (!client) return [];
  const { data: userData } = await client.auth.getUser();
  if (!userData?.user) return [];

  const { data, error } = await client
    .from('orders')
    .select('*')
    .eq('user_id', userData.user.id)
    .order('created_at', { ascending: false });

  if (error || !data) return [];
  return data.map(mapSupabaseOrderRow);
}

/**
 * Reads published products, categories, and storefront settings directly from Supabase
 * using RLS-protected public read access (VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY).
 */
export async function fetchPublicStorefrontFromSupabase(): Promise<{
  settings: WebsiteSettings | null;
  categories: Category[];
  products: Product[];
}> {
  const client = await requireSupabaseClient();

  const [settingsRes, categoriesRes, productsRes] = await Promise.all([
    client.from('website_settings').select('*').eq('id', 1).limit(1),
    client.from('categories').select('*').order('display_order', { ascending: true }),
    client
      .from('products')
      .select('*')
      .eq('published', true)
      .order('created_at', { ascending: false }),
  ]);

  if (settingsRes.error && categoriesRes.error && productsRes.error) {
    throw new Error(
      productsRes.error.message ||
        categoriesRes.error.message ||
        settingsRes.error.message ||
        'Failed to load storefront from Supabase.'
    );
  }

  const settingsRows = settingsRes.data || [];
  const categoryRows = categoriesRes.data || [];
  const productRows = productsRes.data || [];

  return {
    settings: settingsRows[0] ? mapSupabaseSettingsRow(settingsRows[0]) : null,
    categories: categoryRows.map(mapSupabaseCategoryRow),
    products: productRows.map(mapSupabaseProductRow),
  };
}

/**
 * Live test of Supabase connection, database tables, and configuration status
 */
export async function testSupabaseConnection(): Promise<{
  connected: boolean;
  latencyMs: number;
  message: string;
  hasTables: boolean;
  storageMode?: 'supabase' | 'unconfigured';
}> {
  const start = performance.now();
  try {
    // When running without Vite build-time env vars (e.g., server-provided runtime env), check /api/health first
    if (!isSupabaseConfigured()) {
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
        });
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && contentType.includes('application/json')) {
          const data = await res.json();
          const latencyMs =
            typeof data.latencyMs === 'number' && data.latencyMs > 0
              ? data.latencyMs
              : Math.round(performance.now() - start);
          if (data.connected && data.hasTables) {
            return {
              connected: true,
              latencyMs,
              message: String(data.message || 'Connected to Supabase PostgreSQL.'),
              hasTables: true,
              storageMode: 'supabase',
            };
          }
          if (data.storageMode === 'supabase') {
            return {
              connected: Boolean(data.connected),
              latencyMs,
              message: String(data.message || 'Supabase connection issue.'),
              hasTables: Boolean(data.hasTables),
              storageMode: 'supabase',
            };
          }
        }
      } catch {
        // Ignore missing /api/health on static hosts like Cloudflare Pages
      }
    }

    // Direct browser Supabase client check (works 100% client-side on Cloudflare Pages)
    const client = await ensureSupabaseClientAsync();
    if (client) {
      const clientStart = performance.now();
      const { error } = await client.from('website_settings').select('shop_name').limit(1);
      const clientLatency = Math.round(performance.now() - clientStart);
      if (!error) {
        const [authRpc, lookupRpc] = await Promise.all([
          client.rpc('get_admin_auth_status'),
          client.rpc('lookup_order_status', { p_order_number: '__HEALTH_CHECK__' }),
        ]);
        const missingMigrations: string[] = [];
        if (lookupRpc.error) missingMigrations.push('004_supabase_auth_and_rls_hardening.sql');
        if (authRpc.error) missingMigrations.push('005_restore_username_auth.sql');

        const note =
          missingMigrations.length > 0
            ? ` Note: Run ${missingMigrations.join(' and ')} in Supabase SQL Editor.`
            : ' All visitors and devices share live data.';

        return {
          connected: true,
          latencyMs: clientLatency,
          message: `Connected directly to shared Supabase PostgreSQL (${clientLatency}ms).${note}`,
          hasTables: true,
          storageMode: 'supabase',
        };
      }
      const missingTable =
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.message.toLowerCase().includes('does not exist');
      return {
        connected: missingTable,
        latencyMs: clientLatency,
        message: missingTable
          ? 'Connected to Supabase project, but required tables do not exist yet. Run migrations 003, 004, and 005 in Supabase SQL Editor.'
          : `Supabase check error: ${error.message}`,
        hasTables: false,
        storageMode: 'supabase',
      };
    }

    return {
      connected: false,
      latencyMs: Math.round(performance.now() - start),
      message:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your Cloudflare Pages build environment variables and redeploy.',
      hasTables: false,
      storageMode: 'unconfigured',
    };
  } catch (err: any) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      connected: false,
      latencyMs,
      message: `Connection check failed: ${err?.message || 'Network error'}`,
      hasTables: false,
      storageMode: 'unconfigured',
    };
  }
}
