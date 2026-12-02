import type {
  AdminStatistics,
  CartItem,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  WebsiteSettings,
} from '../types';
import {
  buildCategoryDbPayload,
  buildProductDbPayload,
  buildSettingsDbPayload,
  computeStatistics,
  createInitialStore,
  HERO_IMAGE,
  IMG_MENS_COAT,
  mapSupabaseCategoryRow,
  mapSupabaseOrderRow,
  mapSupabaseProductRow,
  mapSupabaseSettingsRow,
  sanitizeImageUrl,
  sanitizeLinkUrl,
  validateCartAgainstCatalog,
} from '../lib/defaults';
import {
  ensureSupabaseClientAsync,
  fetchPublicStorefrontFromSupabase,
  getActiveSupabaseConfig,
  getActiveSupabaseUrl,
  getAdminScopedSupabaseClient,
  getCurrentCustomerProfile,
  getSupabaseSession,
  requireSupabaseClient,
  upsertCustomerProfile,
} from '../lib/supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

export { HERO_IMAGE, IMG_MENS_COAT };

export const DEFAULT_HERO_IMAGES: string[] = [
  '/hero_fashion_atelier_1791716726410.jpg',
  'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80',
];

export interface AdminUserSession {
  id?: string;
  username: string;
  role: 'admin' | 'super_admin';
  mustChangePassword: boolean;
}

export interface AdminStatusResponse {
  needsSetup: boolean;
  authMode: 'username-password';
  storageMode: 'supabase' | 'unconfigured';
  supabaseConfigured: boolean;
  hasTables: boolean;
  connectionError?: string;
}

export const INITIAL_EMPTY_SETTINGS: WebsiteSettings = {
  shopName: 'FASHIONFLOW PRO',
  logoUrl: '',
  announcementText: '',
  heroImage: HERO_IMAGE,
  heroImages: [...DEFAULT_HERO_IMAGES],
  heroAutoplay: true,
  heroIntervalSeconds: 3,
  heroImagePosition: 'center',
  heroOverlayOpacity: 40,
  heroHeadline: 'Architectural Silhouettes & Natural Fibers',
  heroSubtitle:
    'Curated wardrobe essentials crafted in small batches from Italian wool, Belgian flax linen, and traceable mulberry silk.',
  heroPrimaryButtonText: 'Shop Collection',
  heroPrimaryButtonLink: '#shop',
  heroSecondaryButtonText: 'Explore Lookbook',
  heroSecondaryButtonLink: '#craftsmanship',
  showSecondaryButton: true,
  featuredSectionTitle: 'Curated Wardrobe & Collections',
  featuredSectionSubtitle:
    'Discover modern tailoring, organic cotton essentials, and timeless leather goods. Filter by category or explore all pieces.',
  showEditorialSection: true,
  editorialTitle: 'Small-Batch Tailoring & Material Permanence',
  editorialText: '',
  contactPhone: '',
  contactEmail: '',
  contactAddress: '',
  instagramUrl: '',
  facebookUrl: '',
  pinterestUrl: '',
  footerText: '© 2026 FashionFlow Pro. All rights reserved.',
  shippingFee: 100,
  freeShippingThreshold: 0,
  enableDeliveryFee: true,
  deliveryFeeInDhaka: 100,
  deliveryFeeOutOfDhaka: 120,
  deliveryInDhakaLabel: 'In Dhaka',
  deliveryOutOfDhakaLabel: 'Out of Dhaka',
  deliveryInfo: '',
  returnPolicy: '',
  currencySymbol: '$',
  updatedAt: new Date().toISOString(),
};

// Clean any legacy browser-only localStorage store caches or plaintext tokens
function purgeLegacyBrowserStoreKeys(): void {
  try {
    localStorage.removeItem('fashionflow_pro_store_v1');
    localStorage.removeItem('fashionflow_admin_session');
    localStorage.removeItem('fashionflow_admin_session_token');
    sessionStorage.removeItem('fashionflow_admin_session');
    sessionStorage.removeItem('fashionflow_admin_session_token');
  } catch {
    // ignore storage errors
  }
}

purgeLegacyBrowserStoreKeys();

export function sanitizeHref(url: string | null | undefined, fallback = '#shop'): string {
  if (!url || typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate =
    !hasExplicitScheme &&
    !trimmed.includes(' ') &&
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}([/?#].*)?$/.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return candidate;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

const ADMIN_BEARER_KEY = 'ffp_admin_bearer_token';
let inMemoryAdminBearer = '';

function getAdminBearerToken(): string {
  if (inMemoryAdminBearer) return inMemoryAdminBearer;
  try {
    const stored = sessionStorage.getItem(ADMIN_BEARER_KEY) || '';
    if (stored) inMemoryAdminBearer = stored;
    return stored;
  } catch {
    return '';
  }
}

function setAdminBearerToken(token?: string | null): void {
  const clean = (token || '').trim();
  inMemoryAdminBearer = clean;
  try {
    if (clean) {
      sessionStorage.setItem(ADMIN_BEARER_KEY, clean);
    } else {
      sessionStorage.removeItem(ADMIN_BEARER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function clearAdminBearerToken(): void {
  setAdminBearerToken('');
}

// ------------------------------------------------------------------
// DIRECT CLIENT-SIDE SUPABASE REST/RPC HELPERS (Cloudflare Pages compatible)
// ------------------------------------------------------------------
const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

class ClientSupabaseError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function buildDirectSupabaseHeaders(apiKey: string, adminSessionToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: apiKey,
    'Content-Type': 'application/json',
  };
  if (!apiKey.startsWith('sb_secret_') && !apiKey.startsWith('sb_publishable_')) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  if (adminSessionToken) {
    headers['x-admin-session'] = adminSessionToken;
  }
  return headers;
}

async function requireClientSupabaseConfig(): Promise<{ url: string; key: string }> {
  const cfg = await getActiveSupabaseConfig();
  if (!cfg) {
    throw new ClientSupabaseError(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your Cloudflare Pages environment variables and trigger a new deploy.',
      503,
      'SUPABASE_UNCONFIGURED'
    );
  }
  return cfg;
}

function requireClientAdminToken(): string {
  const token = getAdminBearerToken();
  if (!token) {
    throw new ClientSupabaseError('Administrator sign-in required.', 401, 'UNAUTHORIZED');
  }
  return token;
}

function getAdminWriteClient(): SupabaseClient {
  return getAdminScopedSupabaseClient(getAdminBearerToken());
}

function throwSupabaseError(
  error: { message?: string; code?: string } | null | undefined,
  fallback: string
): never {
  throw new ClientSupabaseError(error?.message || fallback, 400, error?.code);
}

async function directSupabaseRest<T = any>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    prefer?: string;
    adminSessionToken?: string;
  } = {}
): Promise<T> {
  const cfg = await requireClientSupabaseConfig();
  const headers = buildDirectSupabaseHeaders(cfg.key, init.adminSessionToken);
  if (init.prefer) {
    headers['Prefer'] = init.prefer;
  }

  const res = await fetch(`${cfg.url}/rest/v1${path}`, {
    method: init.method || 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const rawMsg =
      (data && typeof data === 'object' && (data.message || data.error_description || data.hint)) ||
      `Supabase REST error (${res.status})`;
    const code = data && typeof data === 'object' ? data.code : undefined;
    // Surface the exact Supabase/PostgREST message so the UI can show the real
    // reason (RLS policy, expired session, invalid column, etc.) instead of a
    // generic "session expired" mask.
    throw new ClientSupabaseError(String(rawMsg), res.status, code);
  }

  return data as T;
}

const directNumericSchemaCache = new Map<string, boolean>();

async function detectNumericPkDirect(adminSessionToken?: string): Promise<boolean> {
  const cfg = await getActiveSupabaseConfig();
  if (!cfg) return false;
  const cached = directNumericSchemaCache.get(cfg.url);
  if (cached !== undefined) return cached;

  try {
    await directSupabaseRest('/products?select=id&id=eq.not_a_numeric_id&limit=1', {
      adminSessionToken,
    });
    directNumericSchemaCache.set(cfg.url, false);
    return false;
  } catch (err: any) {
    const isBigintErr =
      err?.code === '22P02' || String(err?.message || '').toLowerCase().includes('bigint');
    if (isBigintErr) {
      directNumericSchemaCache.set(cfg.url, true);
      return true;
    }
    return false;
  }
}

async function detectNumericPkWithClient(client: SupabaseClient): Promise<boolean> {
  const cacheKey = getActiveSupabaseUrl();
  const cached = directNumericSchemaCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const { error } = await client
    .from('products')
    .select('id')
    .eq('id', 'not_a_numeric_id')
    .limit(1);

  const isBigintErr =
    Boolean(error) &&
    (error!.code === '22P02' || String(error!.message || '').toLowerCase().includes('bigint'));
  directNumericSchemaCache.set(cacheKey, isBigintErr);
  return isBigintErr;
}

function validateImageMagicBytesClient(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mime === 'image/avif') {
    return (
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70 &&
      bytes[8] === 0x61 &&
      bytes[9] === 0x76 &&
      bytes[10] === 0x69 &&
      (bytes[11] === 0x66 || bytes[11] === 0x73)
    );
  }
  return false;
}

async function directLoadStore(
  includeAllProducts: boolean,
  adminSessionToken?: string
): Promise<{
  settings: WebsiteSettings;
  categories: Category[];
  products: Product[];
  source: 'supabase';
}> {
  const [settingsRows, categoryRows, productRows] = await Promise.all([
    directSupabaseRest<any[]>('/website_settings?select=*&id=eq.1&limit=1', {
      adminSessionToken,
    }),
    directSupabaseRest<any[]>('/categories?select=*&order=display_order.asc', {
      adminSessionToken,
    }),
    directSupabaseRest<any[]>(
      includeAllProducts
        ? '/products?select=*&order=created_at.desc'
        : '/products?select=*&published=eq.true&order=created_at.desc',
      { adminSessionToken }
    ),
  ]);

  const fallbackSettings = createInitialStore().settings;
  return {
    settings: settingsRows[0] ? mapSupabaseSettingsRow(settingsRows[0]) : fallbackSettings,
    categories: categoryRows.map(mapSupabaseCategoryRow),
    products: productRows.map(mapSupabaseProductRow),
    source: 'supabase',
  };
}

async function directAdminGetStatus(): Promise<AdminStatusResponse> {
  const cfg = await getActiveSupabaseConfig();
  if (!cfg) {
    return {
      needsSetup: false,
      authMode: 'username-password',
      storageMode: 'unconfigured',
      supabaseConfigured: false,
      hasTables: false,
      connectionError:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your Cloudflare Pages build environment variables and redeploy.',
    };
  }

  let hasTables = true;
  let hasAdmin = false;
  let connectionError: string | undefined;

  try {
    await directSupabaseRest('/website_settings?select=shop_name&limit=1');
    const authStatus = await directSupabaseRest<{ hasAdmin?: boolean }>('/rpc/get_admin_auth_status', {
      method: 'POST',
      body: {},
    });
    hasAdmin = Boolean(authStatus?.hasAdmin);
  } catch (err: any) {
    const missingTable =
      err?.code === '42P01' ||
      err?.code === 'PGRST205' ||
      String(err?.message || '').includes('does not exist');
    const missingRpc =
      err?.code === 'PGRST202' ||
      String(err?.message || '').includes('get_admin_auth_status');

    if (missingTable) {
      hasTables = false;
    } else if (missingRpc) {
      hasAdmin = true;
      connectionError =
        'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor to enable client-side username & password admin login.';
    } else {
      connectionError = err?.message || 'Unable to reach Supabase.';
    }
  }

  return {
    needsSetup: !connectionError && hasTables && !hasAdmin,
    authMode: 'username-password',
    storageMode: 'supabase',
    supabaseConfigured: true,
    hasTables,
    connectionError,
  };
}

export const StoreService = {
  async getStorefrontAsync(): Promise<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    source: 'supabase';
    warning?: string;
  }> {
    const direct = await fetchPublicStorefrontFromSupabase();
    const safeSettings: WebsiteSettings = {
      ...INITIAL_EMPTY_SETTINGS,
      ...(direct.settings || {}),
    };
    if (!Array.isArray(safeSettings.heroImages) || safeSettings.heroImages.length === 0) {
      safeSettings.heroImages = safeSettings.heroImage
        ? [safeSettings.heroImage]
        : [...DEFAULT_HERO_IMAGES];
    }
    return {
      settings: safeSettings,
      categories: direct.categories,
      products: direct.products,
      source: 'supabase',
    };
  },

  async validateCheckoutAsync(
    items: CartItem[],
    selectedDeliveryZone?: string
  ): Promise<{
    valid: boolean;
    errors: string[];
    items: OrderItem[];
    subtotal: number;
    shippingFee: number;
    total: number;
    freeShippingThreshold: number;
    currencySymbol: string;
    deliveryZone: string;
    isDeliveryFeeEnabled: boolean;
  }> {
    const store = await this.getStorefrontAsync();
    return validateCartAgainstCatalog(
      items,
      store.products,
      store.settings,
      selectedDeliveryZone
    );
  },

  async placeOrderAsync(payload: {
    idempotencyKey?: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    deliveryAddress: string;
    city: string;
    postalCode?: string;
    orderNotes?: string;
    checkoutSource: 'buy_now' | 'cart';
    items: CartItem[];
    deliveryZone?: string;
  }): Promise<{ success: boolean; order?: Order; error?: string }> {
    try {
      const session = await getSupabaseSession().catch(() => null);

      const client = await requireSupabaseClient();
      const store = await this.getStorefrontAsync();
      const validation = validateCartAgainstCatalog(
        payload.items,
        store.products,
        store.settings,
        payload.deliveryZone
      );
      if (!validation.valid) {
        return {
          success: false,
          error: validation.errors[0] || 'Unable to validate items against live stock.',
        };
      }

      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `FFP-${new Date().getFullYear()}-${randomSuffix}`;
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const rpcPayloadWithZone = {
        p_order_id: orderId,
        p_order_number: orderNumber,
        p_idempotency_key: payload.idempotencyKey || null,
        p_customer_name: payload.customerName.trim(),
        p_customer_phone: payload.customerPhone.trim(),
        p_customer_email: payload.customerEmail?.trim() || null,
        p_delivery_address: payload.deliveryAddress.trim(),
        p_city: payload.city.trim(),
        p_postal_code: payload.postalCode?.trim() || null,
        p_order_notes: payload.orderNotes?.trim() || null,
        p_checkout_source: payload.checkoutSource === 'cart' ? 'cart' : 'buy_now',
        p_items: validation.items.map((it) => ({
          productId: it.productId,
          size: it.size,
          color: it.color,
          quantity: it.quantity,
        })),
        p_delivery_zone: validation.deliveryZone,
      };

      let { data: rpcRes, error: rpcErr } = await client.rpc(
        'create_verified_order',
        rpcPayloadWithZone
      );

      if (
        rpcErr &&
        (rpcErr.code === 'PGRST202' || String(rpcErr.message || '').includes('create_verified_order'))
      ) {
        const { p_delivery_zone: _omit, ...rpcPayload12 } = rpcPayloadWithZone;
        const retry = await client.rpc('create_verified_order', rpcPayload12);
        rpcRes = retry.data;
        rpcErr = retry.error;
      }

      if (rpcErr) {
        return {
          success: false,
          error: rpcErr.message || 'Unable to reserve stock and place order.',
        };
      }

      if (session?.user) {
        await upsertCustomerProfile({
          fullName: payload.customerName,
          phone: payload.customerPhone,
          email: payload.customerEmail || session.user.email || '',
          defaultAddress: payload.deliveryAddress,
          city: payload.city,
          postalCode: payload.postalCode || '',
        }).catch(() => {});
      }

      const now = new Date().toISOString();
      const order: Order = {
        id: String(rpcRes?.orderId || orderId),
        orderNumber: String(rpcRes?.orderNumber || orderNumber),
        customerName: payload.customerName.trim(),
        customerPhone: payload.customerPhone.trim(),
        customerEmail: payload.customerEmail?.trim() || '',
        deliveryAddress: payload.deliveryAddress.trim(),
        city: payload.city.trim(),
        postalCode: payload.postalCode?.trim() || '',
        orderNotes: payload.orderNotes?.trim() || '',
        items: Array.isArray(rpcRes?.items) ? rpcRes.items : validation.items,
        subtotal: Number(rpcRes?.subtotal ?? validation.subtotal),
        shippingFee: Number(rpcRes?.shippingFee ?? validation.shippingFee),
        total: Number(rpcRes?.total ?? validation.total),
        deliveryZone: String(rpcRes?.deliveryZone || validation.deliveryZone),
        status: 'Pending',
        isDemo: false,
        checkoutSource: payload.checkoutSource,
        history: Array.isArray(rpcRes?.history)
          ? rpcRes.history
          : [{ status: 'Pending', timestamp: now, note: 'Order verified and confirmed in database' }],
        createdAt: String(rpcRes?.createdAt || now),
        updatedAt: String(rpcRes?.updatedAt || now),
      };

      return { success: true, order };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Unable to place order. Please try again.',
      };
    }
  },

  async lookupOrderDetailedAsync(
    orderNumber: string
  ): Promise<{ order: Order | null; error?: string }> {
    const clean = orderNumber.trim();
    if (!clean) return { order: null };
    try {
      const client = await ensureSupabaseClientAsync();
      if (!client) {
        return { order: null, error: 'Supabase is not configured.' };
      }
      const { data, error } = await client.rpc('lookup_order_status', {
        p_order_number: clean,
      });
      if (error) {
        return { order: null, error: error.message || 'Unable to verify order.' };
      }
      return { order: (data as Order) || null };
    } catch (err: any) {
      return { order: null, error: err?.message || 'Network error verifying order.' };
    }
  },

  async lookupOrderAsync(orderNumber: string): Promise<Order | null> {
    const res = await this.lookupOrderDetailedAsync(orderNumber);
    return res.order;
  },

  async getCustomerProfileForCheckout() {
    return getCurrentCustomerProfile();
  },

  // ------------------------------------------------------------------
  // USERNAME & PASSWORD ADMIN AUTHENTICATION
  // 100% client-side: talks directly to Supabase REST/RPC from the browser
  // ------------------------------------------------------------------
  async adminGetStatus(): Promise<AdminStatusResponse> {
    try {
      return await directAdminGetStatus();
    } catch (err: any) {
      return {
        needsSetup: false,
        authMode: 'username-password',
        storageMode: 'unconfigured',
        supabaseConfigured: false,
        hasTables: false,
        connectionError: err?.message || 'Network error checking admin status.',
      };
    }
  },

  async adminSetupAsync(
    username: string,
    password: string
  ): Promise<{
    success: boolean;
    user?: AdminUserSession;
    error?: string;
  }> {
    const cleanUsername = username.trim();
    const cleanPassword = password;

    if (cleanUsername.length < 3) {
      return { success: false, error: 'Administrator ID must be at least 3 characters.' };
    }
    if (cleanPassword.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long.' };
    }

    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        error?: string;
        sessionToken?: string;
        user?: AdminUserSession;
      }>('/rpc/setup_initial_admin', {
        method: 'POST',
        body: { p_username: cleanUsername, p_password: cleanPassword },
      });

      if (!rpcRes?.success || !rpcRes.sessionToken || !rpcRes.user) {
        return { success: false, error: rpcRes?.error || 'Unable to complete initial setup.' };
      }
      setAdminBearerToken(rpcRes.sessionToken);
      return { success: true, user: rpcRes.user };
    } catch (err: any) {
      if (err?.code === 'PGRST202' || String(err?.message || '').includes('setup_initial_admin')) {
        return {
          success: false,
          error:
            'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor before creating the administrator account.',
        };
      }
      return { success: false, error: err?.message || 'Unable to complete initial setup.' };
    }
  },

  async adminLoginAsync(
    usernameInput: string,
    passwordInput: string
  ): Promise<{
    success: boolean;
    user?: AdminUserSession;
    error?: string;
  }> {
    const cleanUsername = usernameInput.trim();
    const cleanPassword = passwordInput;

    if (!cleanUsername || !cleanPassword) {
      return { success: false, error: 'Please enter both Administrator ID and Password.' };
    }

    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        error?: string;
        sessionToken?: string;
        user?: AdminUserSession;
      }>('/rpc/login_admin_with_username', {
        method: 'POST',
        body: { p_username: cleanUsername, p_password: cleanPassword },
      });

      if (!rpcRes?.success || !rpcRes.sessionToken || !rpcRes.user) {
        return {
          success: false,
          error:
            rpcRes?.error ||
            'Invalid administrator credentials. Please check your ID and Password.',
        };
      }

      setAdminBearerToken(rpcRes.sessionToken);
      return { success: true, user: rpcRes.user };
    } catch (err: any) {
      if (err?.code === 'PGRST202' || String(err?.message || '').includes('login_admin_with_username')) {
        return {
          success: false,
          error:
            'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor to log in with username & password.',
        };
      }
      return {
        success: false,
        error: err?.message || 'Unable to sign in with Supabase.',
      };
    }
  },

  async verifyAdminSessionAsync(): Promise<{
    valid: boolean;
    user?: AdminUserSession;
    error?: string;
  }> {
    try {
      const token = getAdminBearerToken();
      if (!token) {
        return { valid: false };
      }

      const res = await directSupabaseRest<{
        valid?: boolean;
        user?: AdminUserSession;
      }>('/rpc/verify_admin_session_token', {
        method: 'POST',
        body: { p_token: token },
      });

      if (!res?.valid || !res.user?.username) {
        clearAdminBearerToken();
        return { valid: false };
      }
      return { valid: true, user: res.user };
    } catch (err: any) {
      return { valid: false, error: err?.message };
    }
  },

  async adminLogoutAsync(): Promise<void> {
    const token = getAdminBearerToken();
    if (token) {
      await directSupabaseRest('/rpc/logout_admin_session_token', {
        method: 'POST',
        body: { p_token: token },
      }).catch(() => {});
    }
    clearAdminBearerToken();
    purgeLegacyBrowserStoreKeys();
  },

  async adminChangePasswordAsync(
    currentPassword: string,
    newPassword?: string,
    newUsername?: string
  ): Promise<{ success: boolean; user?: AdminUserSession; error?: string }> {
    const cleanNewPassword = (newPassword || '').trim();
    const cleanNewUsername = (newUsername || '').trim();

    if (!currentPassword) {
      return { success: false, error: 'Current password is required.' };
    }
    if (!cleanNewPassword && !cleanNewUsername) {
      return { success: false, error: 'Enter a new username, a new password, or both.' };
    }
    if (cleanNewUsername && cleanNewUsername.length < 3) {
      return { success: false, error: 'Administrator ID must be at least 3 characters.' };
    }
    if (cleanNewPassword && cleanNewPassword.length < 8) {
      return { success: false, error: 'New password must be at least 8 characters long.' };
    }

    try {
      const token = requireClientAdminToken();
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        error?: string;
        user?: AdminUserSession;
      }>('/rpc/change_admin_credentials_with_token', {
        method: 'POST',
        body: {
          p_token: token,
          p_current_password: currentPassword,
          p_new_password: cleanNewPassword || null,
          p_new_username: cleanNewUsername || null,
        },
      });
      if (!rpcRes?.success || !rpcRes.user) {
        return { success: false, error: rpcRes?.error || 'Failed to update credentials.' };
      }
      return { success: true, user: rpcRes.user };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update credentials.' };
    }
  },

  async adminGetDashboardAsync(): Promise<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    orders: Order[];
    statistics: AdminStatistics;
    storageMode: 'supabase';
    warning?: string;
  }> {
    const token = requireClientAdminToken();
    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
        settings?: Record<string, unknown> | null;
        categories?: any[];
        products?: any[];
        orders?: any[];
      }>('/rpc/admin_get_dashboard_with_token', {
        method: 'POST',
        body: { p_token: token },
      });

      if (!rpcRes?.success) {
        if (rpcRes?.code === 'SESSION_EXPIRED' || rpcRes?.code === 'UNAUTHORIZED') {
          clearAdminBearerToken();
          throw new ClientSupabaseError(
            rpcRes.error || 'Your administrator session expired. Please sign in again.',
            401,
            rpcRes.code
          );
        }
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to load dashboard data from Supabase.',
          400,
          rpcRes?.code
        );
      }

      const fallbackSettings = createInitialStore().settings;
      const settings = rpcRes.settings
        ? mapSupabaseSettingsRow(rpcRes.settings)
        : fallbackSettings;
      const categories = (Array.isArray(rpcRes.categories) ? rpcRes.categories : []).map(
        mapSupabaseCategoryRow
      );
      const products = (Array.isArray(rpcRes.products) ? rpcRes.products : []).map(
        mapSupabaseProductRow
      );
      const orders = (Array.isArray(rpcRes.orders) ? rpcRes.orders : []).map(
        mapSupabaseOrderRow
      );

      return {
        settings,
        categories,
        products,
        orders,
        statistics: computeStatistics(products, orders),
        storageMode: 'supabase',
      };
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_get_dashboard_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const [store, orderRows] = await Promise.all([
      directLoadStore(true, token),
      directSupabaseRest<any[]>('/orders?select=*&order=created_at.desc', {
        adminSessionToken: token,
      }),
    ]);
    const orders = orderRows.map(mapSupabaseOrderRow);
    return {
      settings: store.settings,
      categories: store.categories,
      products: store.products,
      orders,
      statistics: computeStatistics(store.products, orders),
      storageMode: 'supabase',
      warning:
        'Run supabase/migrations/007_admin_orders_and_catalog_rpcs.sql in Supabase SQL Editor so customer orders and admin updates load reliably across all sessions.',
    };
  },

  async adminSaveSettingsAsync(
    newSettings: Partial<WebsiteSettings>
  ): Promise<{ settings: WebsiteSettings; warning?: string }> {
    const token = getAdminBearerToken();
    const client = getAdminWriteClient();
    const { data: settingsRows, error: loadError } = await client
      .from('website_settings')
      .select('*')
      .eq('id', 1)
      .limit(1);
    if (loadError) {
      throwSupabaseError(loadError, 'Failed to load website settings from Supabase.');
    }

    const currentSettings = settingsRows?.[0]
      ? mapSupabaseSettingsRow(settingsRows[0])
      : createInitialStore().settings;
    const merged: WebsiteSettings = {
      ...currentSettings,
      ...newSettings,
      updatedAt: new Date().toISOString(),
    };

    if (merged.heroImages && merged.heroImages.length > 0) {
      merged.heroImages = merged.heroImages.map((u) => sanitizeImageUrl(u)).filter(Boolean);
      merged.heroImage = merged.heroImages[0] || HERO_IMAGE;
    } else if (merged.heroImage) {
      merged.heroImage = sanitizeImageUrl(merged.heroImage, HERO_IMAGE) || HERO_IMAGE;
      merged.heroImages = [merged.heroImage];
    } else {
      merged.heroImage = HERO_IMAGE;
      merged.heroImages = [HERO_IMAGE];
    }

    merged.logoUrl = sanitizeImageUrl(merged.logoUrl, '');
    merged.heroPrimaryButtonLink = sanitizeLinkUrl(merged.heroPrimaryButtonLink, '#shop');
    merged.heroSecondaryButtonLink = sanitizeLinkUrl(
      merged.heroSecondaryButtonLink,
      '#craftsmanship'
    );
    merged.instagramUrl = sanitizeLinkUrl(merged.instagramUrl, '');
    merged.facebookUrl = sanitizeLinkUrl(merged.facebookUrl, '');
    merged.pinterestUrl = sanitizeLinkUrl(merged.pinterestUrl, '');

    const payload = buildSettingsDbPayload(merged);

    // Preferred path: token-verified SECURITY DEFINER RPC (migration 006).
    // It validates the exact login session token, so it works even if the
    // x-admin-session header is not visible to RLS policies.
    const { data: rpcData, error: rpcError } = await client.rpc(
      'admin_save_settings_with_token',
      { p_token: token, p_settings: payload }
    );

    if (!rpcError) {
      const result = rpcData as
        | {
            success?: boolean;
            code?: string;
            error?: string;
            settings?: Record<string, unknown>;
          }
        | null;

      if (result?.success && result.settings) {
        return { settings: mapSupabaseSettingsRow(result.settings) };
      }
      if (result?.code === 'SESSION_EXPIRED' || result?.code === 'UNAUTHORIZED') {
        throw new ClientSupabaseError(
          result.error || 'Your administrator session expired. Please sign in again.',
          401,
          result.code
        );
      }
      throw new ClientSupabaseError(
        result?.error || 'Failed to save website settings.',
        400,
        result?.code
      );
    }

    const rpcMissing =
      rpcError.code === 'PGRST202' ||
      String(rpcError.message || '')
        .toLowerCase()
        .includes('admin_save_settings_with_token');
    if (!rpcMissing) {
      throwSupabaseError(rpcError, 'Failed to save website settings.');
    }

    // Fallback for databases where migration 006 has not been applied yet.
    const { data, error } = await client
      .from('website_settings')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .maybeSingle();
    if (error) {
      throwSupabaseError(error, 'Failed to save website settings.');
    }
    return {
      settings: data ? mapSupabaseSettingsRow(data) : merged,
    };
  },

  async adminSaveProductAsync(product: Partial<Product>): Promise<Product> {
    if (!product.name?.trim()) {
      throw new Error('Product name is required.');
    }

    const token = requireClientAdminToken();
    const now = new Date().toISOString();

    const cleanImages = (Array.isArray(product.images) ? product.images : [])
      .map((u) => sanitizeImageUrl(u))
      .filter(Boolean);

    const productToSave: Product = {
      id: product.id ? String(product.id) : '',
      name: product.name.trim(),
      sku: (product.sku || `FFP-${Date.now().toString().slice(-4)}`).trim(),
      description: product.description ?? '',
      price: Math.max(0, Number(product.price ?? 100)),
      originalPrice:
        product.originalPrice != null && Number(product.originalPrice) >= 0
          ? Number(product.originalPrice)
          : null,
      images: cleanImages.length > 0 ? cleanImages : [HERO_IMAGE],
      categoryIds: Array.isArray(product.categoryIds) ? product.categoryIds.map(String) : [],
      sizes:
        Array.isArray(product.sizes) && product.sizes.length > 0
          ? product.sizes
          : ['S', 'M', 'L'],
      colors:
        Array.isArray(product.colors) && product.colors.length > 0
          ? product.colors
          : [{ name: 'Default', hex: '#222222' }],
      stock: Math.max(0, Math.floor(Number(product.stock ?? 10))),
      featured: product.featured ?? false,
      newArrival: product.newArrival ?? true,
      onSale: product.onSale ?? false,
      published: product.published ?? true,
      isDemo: product.isDemo ?? false,
      createdAt: product.createdAt || now,
      updatedAt: now,
    };

    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
        product?: Record<string, unknown>;
      }>('/rpc/admin_save_product_with_token', {
        method: 'POST',
        body: {
          p_token: token,
          p_product: buildProductDbPayload(productToSave, !productToSave.id),
        },
      });

      if (!rpcRes?.success || !rpcRes.product) {
        if (rpcRes?.code === 'SESSION_EXPIRED' || rpcRes?.code === 'UNAUTHORIZED') {
          throw new ClientSupabaseError(
            rpcRes.error || 'Your administrator session expired. Please sign in again.',
            401,
            rpcRes.code
          );
        }
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to save product.',
          400,
          rpcRes?.code
        );
      }

      return mapSupabaseProductRow(rpcRes.product);
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_save_product_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const client = getAdminWriteClient();
    const { data: productRows, error: loadError } = await client
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });
    if (loadError) {
      throwSupabaseError(loadError, 'Failed to load products from Supabase.');
    }
    const existingProducts = (productRows || []).map(mapSupabaseProductRow);
    const existing = product.id ? existingProducts.find((p) => p.id === product.id) : undefined;

    if (existing) {
      const { data, error } = await client
        .from('products')
        .update(buildProductDbPayload(productToSave, true))
        .eq('id', existing.id)
        .select('*')
        .maybeSingle();
      if (error) {
        throwSupabaseError(error, 'Failed to update product.');
      }
      if (!data) {
        throw new ClientSupabaseError(
          'Product update was blocked by RLS or your administrator session expired. Run migration 007 and sign in again.',
          403,
          'RLS_BLOCKED'
        );
      }
      return mapSupabaseProductRow(data);
    }

    const isNumericPk = await detectNumericPkWithClient(client);
    const generatedId = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const insertPayload = buildProductDbPayload(
      { ...productToSave, id: isNumericPk ? '' : generatedId },
      isNumericPk
    );

    const firstInsert = await client
      .from('products')
      .insert(insertPayload)
      .select('*')
      .maybeSingle();

    if (!firstInsert.error) {
      if (!firstInsert.data) {
        throw new ClientSupabaseError(
          'Product insert returned no rows. Run migration 007 and sign in again.',
          403,
          'RLS_BLOCKED'
        );
      }
      return mapSupabaseProductRow(firstInsert.data);
    }

    const isBigintErr =
      !isNumericPk &&
      (firstInsert.error.code === '22P02' ||
        String(firstInsert.error.message || '').toLowerCase().includes('bigint'));
    if (!isBigintErr) {
      throwSupabaseError(firstInsert.error, 'Failed to create product.');
    }

    directNumericSchemaCache.set(getActiveSupabaseUrl(), true);
    const retryInsert = await client
      .from('products')
      .insert(buildProductDbPayload({ ...productToSave, id: '' }, true))
      .select('*')
      .maybeSingle();
    if (retryInsert.error) {
      throwSupabaseError(retryInsert.error, 'Failed to create product.');
    }
    if (!retryInsert.data) {
      throw new ClientSupabaseError(
        'Product insert returned no rows. Run migration 007 and sign in again.',
        403,
        'RLS_BLOCKED'
      );
    }
    return mapSupabaseProductRow(retryInsert.data);
  },

  async adminDeleteProductAsync(id: string): Promise<{ success: boolean }> {
    const token = requireClientAdminToken();
    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
      }>('/rpc/admin_delete_product_with_token', {
        method: 'POST',
        body: { p_token: token, p_product_id: id },
      });

      if (!rpcRes?.success) {
        if (rpcRes?.code === 'SESSION_EXPIRED' || rpcRes?.code === 'UNAUTHORIZED') {
          throw new ClientSupabaseError(
            rpcRes.error || 'Your administrator session expired. Please sign in again.',
            401,
            rpcRes.code
          );
        }
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to delete product.',
          400,
          rpcRes?.code
        );
      }
      return { success: true };
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_delete_product_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const client = getAdminWriteClient();
    const { data, error } = await client
      .from('products')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) {
      throwSupabaseError(error, 'Failed to delete product.');
    }
    if (!data || data.length === 0) {
      throw new ClientSupabaseError(
        'Product deletion was blocked by RLS or your administrator session expired. Run migration 007 and sign in again.',
        403,
        'RLS_BLOCKED'
      );
    }
    return { success: true };
  },

  async adminSaveCategoryAsync(category: Partial<Category>): Promise<Category> {
    if (!category.name?.trim()) {
      throw new Error('Category name is required.');
    }

    const token = requireClientAdminToken();
    const name = category.name.trim();
    const slug =
      (category.slug || '').trim() ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') ||
      `cat-${Date.now()}`;

    const categoryToSave: Category = {
      id: category.id ? String(category.id) : '',
      name,
      slug,
      description: category.description ?? '',
      image: sanitizeImageUrl(category.image, IMG_MENS_COAT) || IMG_MENS_COAT,
      displayOrder: category.displayOrder ?? 1,
      featured: category.featured ?? true,
    };

    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
        category?: Record<string, unknown>;
      }>('/rpc/admin_save_category_with_token', {
        method: 'POST',
        body: {
          p_token: token,
          p_category: buildCategoryDbPayload(categoryToSave, !categoryToSave.id),
        },
      });

      if (!rpcRes?.success || !rpcRes.category) {
        if (rpcRes?.code === 'SESSION_EXPIRED' || rpcRes?.code === 'UNAUTHORIZED') {
          throw new ClientSupabaseError(
            rpcRes.error || 'Your administrator session expired. Please sign in again.',
            401,
            rpcRes.code
          );
        }
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to save category.',
          400,
          rpcRes?.code
        );
      }
      return mapSupabaseCategoryRow(rpcRes.category);
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_save_category_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const store = await directLoadStore(true, token);
    const existing = category.id ? store.categories.find((c) => c.id === category.id) : undefined;
    const fallbackCategory: Category = {
      ...categoryToSave,
      id: existing?.id || `cat-${slug}-${Date.now().toString(36).slice(-4)}`,
      displayOrder: category.displayOrder ?? existing?.displayOrder ?? store.categories.length + 1,
    };

    if (existing) {
      const rows = await directSupabaseRest<any[]>(
        `/categories?id=eq.${encodeURIComponent(existing.id)}`,
        {
          method: 'PATCH',
          prefer: 'return=representation',
          body: buildCategoryDbPayload(fallbackCategory, true),
          adminSessionToken: token,
        }
      );
      return rows[0] ? mapSupabaseCategoryRow(rows[0]) : fallbackCategory;
    }

    const cfg = await requireClientSupabaseConfig();
    const isNumericPk = await detectNumericPkDirect(token);
    let rows: any[];
    try {
      rows = await directSupabaseRest<any[]>('/categories', {
        method: 'POST',
        prefer: 'return=representation',
        body: buildCategoryDbPayload(fallbackCategory, isNumericPk),
        adminSessionToken: token,
      });
    } catch (insertErr: any) {
      const isBigintErr =
        !isNumericPk &&
        (insertErr?.code === '22P02' ||
          String(insertErr?.message || '').toLowerCase().includes('bigint'));
      if (!isBigintErr) throw insertErr;
      directNumericSchemaCache.set(cfg.url, true);
      rows = await directSupabaseRest<any[]>('/categories', {
        method: 'POST',
        prefer: 'return=representation',
        body: buildCategoryDbPayload(fallbackCategory, true),
        adminSessionToken: token,
      });
    }
    return rows[0] ? mapSupabaseCategoryRow(rows[0]) : fallbackCategory;
  },

  async adminReorderCategoriesAsync(categoryIds: string[]): Promise<{ success: boolean }> {
    const token = requireClientAdminToken();
    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
      }>('/rpc/admin_reorder_categories_with_token', {
        method: 'POST',
        body: { p_token: token, p_category_ids: categoryIds },
      });
      if (!rpcRes?.success) {
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to reorder categories.',
          rpcRes?.code === 'SESSION_EXPIRED' ? 401 : 400,
          rpcRes?.code
        );
      }
      return { success: true };
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_reorder_categories_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const now = new Date().toISOString();
    await Promise.all(
      categoryIds.map((id, idx) =>
        directSupabaseRest(`/categories?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { display_order: idx + 1, updated_at: now },
          adminSessionToken: token,
        })
      )
    );
    return { success: true };
  },

  async adminDeleteCategoryAsync(
    id: string,
    reassignToId?: string
  ): Promise<{ success: boolean }> {
    const token = requireClientAdminToken();
    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        code?: string;
        error?: string;
      }>('/rpc/admin_delete_category_with_token', {
        method: 'POST',
        body: {
          p_token: token,
          p_category_id: id,
          p_reassign_to_id: reassignToId || 'none',
        },
      });
      if (!rpcRes?.success) {
        throw new ClientSupabaseError(
          rpcRes?.error || 'Failed to delete category.',
          rpcRes?.code === 'SESSION_EXPIRED' ? 401 : 400,
          rpcRes?.code
        );
      }
      return { success: true };
    } catch (err: any) {
      const rpcMissing =
        err?.code === 'PGRST202' ||
        String(err?.message || '')
          .toLowerCase()
          .includes('admin_delete_category_with_token');
      if (!rpcMissing) {
        throw err;
      }
    }

    const store = await directLoadStore(true, token);
    const affected = store.products.filter((p) => p.categoryIds.includes(id));
    const now = new Date().toISOString();

    await Promise.all(
      affected.map((p) => {
        let nextIds = p.categoryIds.filter((cid) => cid !== id);
        if (reassignToId && reassignToId !== 'none' && !nextIds.includes(reassignToId)) {
          nextIds = [...nextIds, reassignToId];
        }
        return directSupabaseRest(`/products?id=eq.${encodeURIComponent(p.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { category_ids: nextIds, updated_at: now },
          adminSessionToken: token,
        });
      })
    );

    await directSupabaseRest(`/categories?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
      adminSessionToken: token,
    });
    return { success: true };
  },

  async adminUpdateOrderStatusAsync(
    orderId: string,
    status: OrderStatus,
    note?: string
  ): Promise<{ success: boolean; order?: Order; error?: string }> {
    if (!VALID_ORDER_STATUSES.includes(status)) {
      return { success: false, error: 'Invalid order status.' };
    }

    try {
      const token = requireClientAdminToken();

      try {
        const rpcRes = await directSupabaseRest<{
          success?: boolean;
          code?: string;
          error?: string;
          order?: Record<string, unknown>;
        }>('/rpc/admin_update_order_status_with_token', {
          method: 'POST',
          body: {
            p_token: token,
            p_order_id: orderId,
            p_status: status,
            p_note: note?.trim() || null,
          },
        });

        if (!rpcRes?.success || !rpcRes.order) {
          return {
            success: false,
            error: rpcRes?.error || 'Failed to update order status.',
          };
        }
        return { success: true, order: mapSupabaseOrderRow(rpcRes.order) };
      } catch (rpcErr: any) {
        const rpcMissing =
          rpcErr?.code === 'PGRST202' ||
          String(rpcErr?.message || '')
            .toLowerCase()
            .includes('admin_update_order_status_with_token');
        if (!rpcMissing) {
          throw rpcErr;
        }
      }

      const now = new Date().toISOString();
      const cleanNote =
        (note || '').trim() || `Status updated to ${status} by administrator.`;

      const rows = await directSupabaseRest<any[]>(
        `/orders?select=*&id=eq.${encodeURIComponent(orderId)}&limit=1`,
        { adminSessionToken: token }
      );
      if (!rows[0]) {
        return { success: false, error: 'Order not found.' };
      }

      const order = mapSupabaseOrderRow(rows[0]);
      const wasCancelled = order.status === 'Cancelled';
      order.status = status;
      order.updatedAt = now;
      order.history = [{ status, timestamp: now, note: cleanNote }, ...(order.history || [])];

      await directSupabaseRest(`/orders?id=eq.${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          status: order.status,
          history: order.history,
          updated_at: now,
        },
        adminSessionToken: token,
      });

      if (status === 'Cancelled' && !wasCancelled) {
        for (const item of order.items) {
          const prodRows = await directSupabaseRest<any[]>(
            `/products?select=id,stock&id=eq.${encodeURIComponent(item.productId)}&limit=1`,
            { adminSessionToken: token }
          );
          if (prodRows[0]) {
            await directSupabaseRest(`/products?id=eq.${encodeURIComponent(item.productId)}`, {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: {
                stock: Number(prodRows[0].stock) + item.quantity,
                updated_at: now,
              },
              adminSessionToken: token,
            });
          }
        }
      }

      return { success: true, order };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update order status.' };
    }
  },

  async adminClearDemoOrdersAsync(): Promise<{ success: boolean; clearedCount: number }> {
    const token = requireClientAdminToken();
    try {
      const rpcRes = await directSupabaseRest<{
        success?: boolean;
        error?: string;
        clearedCount?: number;
      }>('/rpc/admin_clear_demo_orders_with_token', {
        method: 'POST',
        body: { p_token: token },
      });
      if (!rpcRes?.success) {
        throw new Error(rpcRes?.error || 'Failed to clear demo orders.');
      }
      return { success: true, clearedCount: Number(rpcRes.clearedCount || 0) };
    } catch (rpcErr: any) {
      const rpcMissing =
        rpcErr?.code === 'PGRST202' ||
        String(rpcErr?.message || '')
          .toLowerCase()
          .includes('admin_clear_demo_orders_with_token');
      if (!rpcMissing) {
        throw rpcErr;
      }
    }

    const rows = await directSupabaseRest<any[]>('/orders?is_demo=eq.true', {
      method: 'DELETE',
      prefer: 'return=representation',
      adminSessionToken: token,
    });
    return { success: true, clearedCount: rows.length };
  },

  async adminDeleteOrderAsync(
    orderId: string
  ): Promise<{ success: boolean; error?: string }> {
    const cleanId = String(orderId || '').trim();
    if (!cleanId) {
      return { success: false, error: 'Order ID is required.' };
    }

    try {
      const token = requireClientAdminToken();

      try {
        const rpcRes = await directSupabaseRest<{
          success?: boolean;
          code?: string;
          error?: string;
        }>('/rpc/admin_delete_order_with_token', {
          method: 'POST',
          body: { p_token: token, p_order_id: cleanId },
        });
        if (!rpcRes?.success) {
          if (rpcRes?.code === 'SESSION_EXPIRED' || rpcRes?.code === 'UNAUTHORIZED') {
            clearAdminBearerToken();
          }
          return {
            success: false,
            error: rpcRes?.error || 'Failed to delete order.',
          };
        }
        return { success: true };
      } catch (rpcErr: any) {
        const rpcMissing =
          rpcErr?.code === 'PGRST202' ||
          String(rpcErr?.message || '')
            .toLowerCase()
            .includes('admin_delete_order_with_token');
        if (!rpcMissing) {
          throw rpcErr;
        }
      }

      // Fallback when migration 007 hasn't been re-run yet
      await directSupabaseRest(`/order_items?order_id=eq.${encodeURIComponent(cleanId)}`, {
        method: 'DELETE',
        prefer: 'return=minimal',
        adminSessionToken: token,
      }).catch(() => {});

      const deletedRows = await directSupabaseRest<any[]>(
        `/orders?id=eq.${encodeURIComponent(cleanId)}`,
        {
          method: 'DELETE',
          prefer: 'return=representation',
          adminSessionToken: token,
        }
      );

      if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
        return {
          success: false,
          error:
            'Order deletion was blocked by RLS or your administrator session expired. Run migration 007 in Supabase SQL Editor and sign in again.',
        };
      }

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to delete order.',
      };
    }
  },

  async adminUploadImageAsync(
    file: File,
    folder = 'uploads'
  ): Promise<{ url: string; storage: 'supabase-storage' }> {
    const cleanFolder = String(folder || 'uploads').replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowedMime.includes(file.type)) {
      throw new Error('Allowed formats: JPEG, PNG, WEBP, AVIF.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Image size limit is 5MB.');
    }

    const cfg = await requireClientSupabaseConfig();
    const token = requireClientAdminToken();
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!validateImageMagicBytesClient(bytes, file.type)) {
      throw new Error('File contents do not match the declared image format.');
    }

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/avif': 'avif',
    };
    const ext = extMap[file.type] || 'jpg';
    const objectPath = `${cleanFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const uploadHeaders: Record<string, string> = {
      apikey: cfg.key,
      'Content-Type': file.type,
      'x-upsert': 'true',
      'cache-control': '31536000',
      'x-admin-session': token,
    };
    if (!cfg.key.startsWith('sb_secret_') && !cfg.key.startsWith('sb_publishable_')) {
      uploadHeaders['Authorization'] = `Bearer ${cfg.key}`;
    }

    const uploadRes = await fetch(
      `${cfg.url}/storage/v1/object/fashion-assets/${objectPath}`,
      {
        method: 'POST',
        headers: uploadHeaders,
        body: bytes,
      }
    );

    if (!uploadRes.ok) {
      const errTxt = await uploadRes.text();
      throw new Error(`Supabase Storage upload failed: ${errTxt || uploadRes.statusText}`);
    }

    const publicUrl = `${cfg.url}/storage/v1/object/public/fashion-assets/${objectPath}`;
    return { url: publicUrl, storage: 'supabase-storage' };
  },

  async adminSeedDefaultsAsync(): Promise<{ success: boolean; storageMode: 'supabase' }> {
    const token = requireClientAdminToken();
    const defaults = createInitialStore();
    const isNumericPk = await detectNumericPkDirect(token);

    await directSupabaseRest('/website_settings?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: buildSettingsDbPayload(defaults.settings),
      adminSessionToken: token,
    });

    if (isNumericPk) {
      await directSupabaseRest('/categories?on_conflict=slug', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: defaults.categories.map((c) => buildCategoryDbPayload(c, true)),
        adminSessionToken: token,
      });
      const catRows = await directSupabaseRest<any[]>('/categories?select=id,slug', {
        adminSessionToken: token,
      });
      const slugToDbId = new Map<string, string>();
      for (const row of catRows) {
        if (row.slug) slugToDbId.set(String(row.slug), String(row.id));
      }
      const legacyIdToDbId = new Map<string, string>();
      for (const defCat of defaults.categories) {
        const mapped = slugToDbId.get(defCat.slug);
        if (mapped) legacyIdToDbId.set(defCat.id, mapped);
      }

      await directSupabaseRest('/products?on_conflict=sku', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: defaults.products.map((p) =>
          buildProductDbPayload(
            {
              ...p,
              categoryIds: p.categoryIds.map((cid) => legacyIdToDbId.get(cid) || cid),
            },
            true
          )
        ),
        adminSessionToken: token,
      });
    } else {
      await directSupabaseRest('/categories?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: defaults.categories.map((c) => buildCategoryDbPayload(c, false)),
        adminSessionToken: token,
      });
      await directSupabaseRest('/products?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=ignore-duplicates,return=minimal',
        body: defaults.products.map((p) => buildProductDbPayload(p, false)),
        adminSessionToken: token,
      });
    }

    return { success: true, storageMode: 'supabase' };
  },
};
