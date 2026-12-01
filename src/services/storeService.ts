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
} from '../../server/defaults';
import {
  ensureSupabaseClientAsync,
  fetchPublicStorefrontFromSupabase,
  getActiveSupabaseConfig,
  getCurrentCustomerProfile,
  getSupabaseSession,
  isSupabaseConfigured,
  requireSupabaseClient,
  upsertCustomerProfile,
} from '../lib/supabase';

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

let backendApiUnavailable = false;
let backendProbePromise: Promise<{
  available: boolean;
  initialStatus?: AdminStatusResponse;
}> | null = null;

function isServerUnconfiguredPayload(status: number, data: any): boolean {
  if (data && typeof data === 'object' && data.storageMode === 'unconfigured') {
    return true;
  }
  if (status === 503 && data && typeof data === 'object') {
    const msg = String(data.error || data.message || '').toLowerCase();
    if (msg.includes('not configured') || msg.includes('environment variables')) {
      return true;
    }
  }
  return false;
}

async function probeBackendAvailability(): Promise<{
  available: boolean;
  initialStatus?: AdminStatusResponse;
}> {
  // On static hosting (Cloudflare Pages) there is no Express/Worker backend for
  // /api/admin/*. As soon as a public Supabase config is available (from build
  // time VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY, or the runtime
  // public-config probe), always talk to Supabase directly from the browser so
  // admin status/login/session never depend on any server API route.
  if (isSupabaseConfigured() || (await getActiveSupabaseConfig())) {
    backendApiUnavailable = true;
    return { available: false };
  }
  if (backendApiUnavailable) return { available: false };
  if (backendProbePromise) return backendProbePromise;

  backendProbePromise = (async () => {
    try {
      const res = await fetch('/api/admin/status', {
        method: 'GET',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        cache: 'no-store',
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json') || res.status === 404 || res.status === 405) {
        backendApiUnavailable = true;
        return { available: false };
      }

      const data = (await res.json().catch(() => null)) as AdminStatusResponse | null;
      if (!res.ok || !data || isServerUnconfiguredPayload(res.status, data)) {
        const directCfg = await getActiveSupabaseConfig();
        if (directCfg) {
          backendApiUnavailable = true;
          return { available: false };
        }
        return { available: Boolean(res.ok && data), initialStatus: data || undefined };
      }

      return { available: true, initialStatus: data };
    } catch {
      backendApiUnavailable = true;
      return { available: false };
    }
  })();

  return backendProbePromise;
}

async function adminApiFetch<T = any>(
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T; backendUnavailable?: boolean }> {
  if (backendApiUnavailable) {
    return { ok: false, status: 0, data: null as T, backendUnavailable: true };
  }

  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  const bearer = getAdminBearerToken();
  if (bearer && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${bearer}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text();
    let data: any = null;
    if (text && contentType.includes('application/json')) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    } else if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        // HTML fallback on Cloudflare Pages or non-JSON gateway response
        backendApiUnavailable = true;
        return { ok: false, status: res.status, data: null as T, backendUnavailable: true };
      }
    }

    if (
      res.status === 404 ||
      res.status === 405 ||
      isServerUnconfiguredPayload(res.status, data)
    ) {
      const directCfg = await getActiveSupabaseConfig();
      if (directCfg) {
        backendApiUnavailable = true;
        return { ok: false, status: res.status, data: data as T, backendUnavailable: true };
      }
    }

    return { ok: res.ok, status: res.status, data: data as T };
  } catch {
    backendApiUnavailable = true;
    return { ok: false, status: 0, data: null as T, backendUnavailable: true };
  }
}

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
    if (res.status === 401 || res.status === 403 || code === '42501') {
      throw new ClientSupabaseError(
        'Administrator session expired or unauthorized. Please sign in again.',
        401,
        code
      );
    }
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
    const client = await ensureSupabaseClientAsync();
    if (client) {
      try {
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
      } catch {
        // Fall through only if an Express/Worker backend might exist
      }
    }

    const res = await fetch('/api/storefront', { method: 'GET', cache: 'no-store' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      throw new Error(
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your Cloudflare Pages environment variables and redeploy.'
      );
    }
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Supabase is not configured. Check your environment variables.');
    }
    const safeSettings: WebsiteSettings = {
      ...INITIAL_EMPTY_SETTINGS,
      ...(data?.settings || {}),
    };
    if (!Array.isArray(safeSettings.heroImages) || safeSettings.heroImages.length === 0) {
      safeSettings.heroImages = safeSettings.heroImage
        ? [safeSettings.heroImage]
        : [...DEFAULT_HERO_IMAGES];
    }
    return {
      settings: safeSettings,
      categories: Array.isArray(data?.categories) ? data.categories : [],
      products: Array.isArray(data?.products) ? data.products : [],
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

      // When Vite build-time env vars exist or backend is known absent (Cloudflare Pages), run directly against Supabase RPC first
      const shouldTryServerOrders = !isSupabaseConfigured() && !backendApiUnavailable;
      if (shouldTryServerOrders) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }

        try {
          const apiRes = await fetch('/api/orders', {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            cache: 'no-store',
          });
          const ct = (apiRes.headers.get('content-type') || '').toLowerCase();
          const apiData = ct.includes('application/json')
            ? await apiRes.json().catch(() => null)
            : null;
          if (apiRes.ok && apiData?.success && apiData?.order) {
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
            return { success: true, order: apiData.order as Order };
          }
          if (apiRes.status >= 400 && apiRes.status < 500 && apiData?.error) {
            return { success: false, error: String(apiData.error) };
          }
        } catch {
          // Fall through to direct Supabase RPC
        }
      }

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

  async lookupOrderAsync(orderNumber: string): Promise<Order | null> {
    const clean = orderNumber.trim();
    if (!clean) return null;
    try {
      const client = await ensureSupabaseClientAsync();
      if (client) {
        const { data, error } = await client.rpc('lookup_order_status', {
          p_order_number: clean,
        });
        if (!error) {
          return (data as Order) || null;
        }
      }
      if (backendApiUnavailable) return null;
      const res = await fetch(
        `/api/orders/lookup?orderNumber=${encodeURIComponent(clean)}`,
        { method: 'GET', cache: 'no-store' }
      );
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !ct.includes('application/json')) return null;
      const body = await res.json();
      return body?.order || null;
    } catch {
      return null;
    }
  },

  async getCustomerProfileForCheckout() {
    return getCurrentCustomerProfile();
  },

  // ------------------------------------------------------------------
  // USERNAME & PASSWORD ADMIN AUTHENTICATION
  // Works seamlessly via server cookies/API OR 100% client-side on Cloudflare Pages
  // ------------------------------------------------------------------
  async adminGetStatus(): Promise<AdminStatusResponse> {
    try {
      const probe = await probeBackendAvailability();
      if (probe.available && probe.initialStatus) {
        return probe.initialStatus;
      }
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

    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<{
        success?: boolean;
        sessionToken?: string;
        user?: AdminUserSession;
        error?: string;
      }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({ username: cleanUsername, password: cleanPassword }),
      });
      if (!backendUnavailable) {
        if (!ok || !data?.success || !data.user) {
          return { success: false, error: data?.error || 'Unable to complete administrator setup.' };
        }
        if (data.sessionToken) {
          setAdminBearerToken(data.sessionToken);
        }
        return { success: true, user: data.user };
      }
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

    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<{
        success?: boolean;
        sessionToken?: string;
        user?: AdminUserSession;
        error?: string;
      }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: cleanUsername, password: cleanPassword }),
      });
      if (!backendUnavailable) {
        if (!ok || !data?.success || !data.user) {
          return {
            success: false,
            error:
              data?.error ||
              'Invalid administrator credentials. Please check your ID and Password.',
          };
        }
        if (data.sessionToken) {
          setAdminBearerToken(data.sessionToken);
        }
        return { success: true, user: data.user };
      }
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
      const probe = await probeBackendAvailability();
      if (probe.available) {
        const { ok, status, data, backendUnavailable } = await adminApiFetch<{
          valid?: boolean;
          user?: AdminUserSession;
          error?: string;
        }>('/api/admin/session', { method: 'GET' });
        if (!backendUnavailable) {
          if (!ok || !data?.valid || !data.user) {
            if (status === 401) {
              clearAdminBearerToken();
            }
            return { valid: false, error: data?.error };
          }
          return { valid: true, user: data.user };
        }
      }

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
    const probe = await probeBackendAvailability().catch(() => ({ available: false }));
    if (probe.available) {
      await adminApiFetch('/api/admin/logout', { method: 'POST', body: '{}' }).catch(() => {});
    } else if (token) {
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

    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<{
        success?: boolean;
        sessionToken?: string;
        user?: AdminUserSession;
        error?: string;
      }>('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword: cleanNewPassword || undefined,
          newUsername: cleanNewUsername || undefined,
        }),
      });
      if (!backendUnavailable) {
        if (!ok || !data?.success) {
          return { success: false, error: data?.error || 'Failed to update credentials.' };
        }
        if (data.sessionToken) {
          setAdminBearerToken(data.sessionToken);
        }
        return { success: true, user: data.user };
      }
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
  }> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/dashboard', {
        method: 'GET',
      });
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to load dashboard data from Supabase.');
        }
        return data;
      }
    }

    const token = requireClientAdminToken();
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
    };
  },

  async adminSaveSettingsAsync(
    newSettings: Partial<WebsiteSettings>
  ): Promise<{ settings: WebsiteSettings; warning?: string }> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(newSettings),
      });
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to save website settings to Supabase.');
        }
        return data;
      }
    }

    const token = requireClientAdminToken();
    const current = await directLoadStore(true, token);
    const merged: WebsiteSettings = {
      ...current.settings,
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
    const rows = await directSupabaseRest<any[]>('/website_settings?on_conflict=id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: payload,
      adminSessionToken: token,
    });
    return {
      settings: rows[0] ? mapSupabaseSettingsRow(rows[0]) : merged,
    };
  },

  async adminSaveProductAsync(product: Partial<Product>): Promise<Product> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify(product),
      });
      if (!backendUnavailable) {
        if (!ok || !data?.product) {
          throw new Error(data?.error || 'Failed to save product to Supabase.');
        }
        return data.product;
      }
    }

    if (!product.name?.trim()) {
      throw new Error('Product name is required.');
    }

    const token = requireClientAdminToken();
    const now = new Date().toISOString();
    const existingProducts = (await directLoadStore(true, token)).products;
    const existing = product.id ? existingProducts.find((p) => p.id === product.id) : undefined;

    const cleanImages = (Array.isArray(product.images) ? product.images : existing?.images || [])
      .map((u) => sanitizeImageUrl(u))
      .filter(Boolean);

    const productToSave: Product = {
      id: existing?.id || '',
      name: product.name.trim(),
      sku: (product.sku || existing?.sku || `FFP-${Date.now().toString().slice(-4)}`).trim(),
      description: product.description ?? existing?.description ?? '',
      price: Math.max(0, Number(product.price ?? existing?.price ?? 100)),
      originalPrice:
        product.originalPrice !== undefined
          ? product.originalPrice != null && Number(product.originalPrice) >= 0
            ? Number(product.originalPrice)
            : null
          : existing?.originalPrice ?? null,
      images: cleanImages.length > 0 ? cleanImages : [HERO_IMAGE],
      categoryIds: Array.isArray(product.categoryIds)
        ? product.categoryIds.map(String)
        : existing?.categoryIds || [],
      sizes:
        Array.isArray(product.sizes) && product.sizes.length > 0
          ? product.sizes
          : existing?.sizes || ['S', 'M', 'L'],
      colors:
        Array.isArray(product.colors) && product.colors.length > 0
          ? product.colors
          : existing?.colors || [{ name: 'Default', hex: '#222222' }],
      stock: Math.max(0, Math.floor(Number(product.stock ?? existing?.stock ?? 10))),
      featured: product.featured ?? existing?.featured ?? false,
      newArrival: product.newArrival ?? existing?.newArrival ?? true,
      onSale: product.onSale ?? existing?.onSale ?? false,
      published: product.published ?? existing?.published ?? true,
      isDemo: existing?.isDemo ?? false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (existing) {
      const rows = await directSupabaseRest<any[]>(
        `/products?id=eq.${encodeURIComponent(existing.id)}`,
        {
          method: 'PATCH',
          prefer: 'return=representation',
          body: buildProductDbPayload(productToSave, true),
          adminSessionToken: token,
        }
      );
      return rows[0] ? mapSupabaseProductRow(rows[0]) : { ...productToSave, id: existing.id };
    }

    const cfg = await requireClientSupabaseConfig();
    const isNumericPk = await detectNumericPkDirect(token);
    const generatedId = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let rows: any[];
    try {
      rows = await directSupabaseRest<any[]>('/products', {
        method: 'POST',
        prefer: 'return=representation',
        body: buildProductDbPayload(
          { ...productToSave, id: isNumericPk ? '' : generatedId },
          isNumericPk
        ),
        adminSessionToken: token,
      });
    } catch (insertErr: any) {
      const isBigintErr =
        !isNumericPk &&
        (insertErr?.code === '22P02' ||
          String(insertErr?.message || '').toLowerCase().includes('bigint'));
      if (!isBigintErr) throw insertErr;
      directNumericSchemaCache.set(cfg.url, true);
      rows = await directSupabaseRest<any[]>('/products', {
        method: 'POST',
        prefer: 'return=representation',
        body: buildProductDbPayload({ ...productToSave, id: '' }, true),
        adminSessionToken: token,
      });
    }
    return rows[0] ? mapSupabaseProductRow(rows[0]) : productToSave;
  },

  async adminDeleteProductAsync(id: string): Promise<{ success: boolean }> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>(
        `/api/admin/products/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to delete product.');
        }
        return { success: true };
      }
    }

    const token = requireClientAdminToken();
    await directSupabaseRest(`/products?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      prefer: 'return=minimal',
      adminSessionToken: token,
    });
    return { success: true };
  },

  async adminSaveCategoryAsync(category: Partial<Category>): Promise<Category> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify(category),
      });
      if (!backendUnavailable) {
        if (!ok || !data?.category) {
          throw new Error(data?.error || 'Failed to save category to Supabase.');
        }
        return data.category;
      }
    }

    if (!category.name?.trim()) {
      throw new Error('Category name is required.');
    }

    const token = requireClientAdminToken();
    const store = await directLoadStore(true, token);
    const existing = category.id ? store.categories.find((c) => c.id === category.id) : undefined;
    const name = category.name.trim();
    const slug =
      (category.slug || '').trim() ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') ||
      `cat-${Date.now()}`;

    const categoryToSave: Category = {
      id: existing?.id || `cat-${slug}-${Date.now().toString(36).slice(-4)}`,
      name,
      slug,
      description: category.description ?? existing?.description ?? '',
      image: sanitizeImageUrl(category.image ?? existing?.image, IMG_MENS_COAT) || IMG_MENS_COAT,
      displayOrder: category.displayOrder ?? existing?.displayOrder ?? store.categories.length + 1,
      featured: category.featured ?? existing?.featured ?? true,
    };

    if (existing) {
      const rows = await directSupabaseRest<any[]>(
        `/categories?id=eq.${encodeURIComponent(existing.id)}`,
        {
          method: 'PATCH',
          prefer: 'return=representation',
          body: buildCategoryDbPayload(categoryToSave, true),
          adminSessionToken: token,
        }
      );
      return rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave;
    }

    const cfg = await requireClientSupabaseConfig();
    const isNumericPk = await detectNumericPkDirect(token);
    let rows: any[];
    try {
      rows = await directSupabaseRest<any[]>('/categories', {
        method: 'POST',
        prefer: 'return=representation',
        body: buildCategoryDbPayload(categoryToSave, isNumericPk),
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
        body: buildCategoryDbPayload(categoryToSave, true),
        adminSessionToken: token,
      });
    }
    return rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave;
  },

  async adminReorderCategoriesAsync(categoryIds: string[]): Promise<{ success: boolean }> {
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>(
        '/api/admin/categories/reorder',
        {
          method: 'POST',
          body: JSON.stringify({ categoryIds }),
        }
      );
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to reorder categories.');
        }
        return { success: true };
      }
    }

    const token = requireClientAdminToken();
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
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>(
        `/api/admin/categories/${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reassignToId }),
        }
      );
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to delete category.');
        }
        return { success: true };
      }
    }

    const token = requireClientAdminToken();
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

    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>(
        `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, note }),
        }
      );
      if (!backendUnavailable) {
        if (!ok || !data?.success) {
          return { success: false, error: data?.error || 'Failed to update order status.' };
        }
        return { success: true, order: data.order };
      }
    }

    try {
      const token = requireClientAdminToken();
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
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/orders/demo', {
        method: 'DELETE',
      });
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to clear demo orders.');
        }
        return { success: true, clearedCount: Number(data?.clearedCount || 0) };
      }
    }

    const token = requireClientAdminToken();
    const rows = await directSupabaseRest<any[]>('/orders?is_demo=eq.true', {
      method: 'DELETE',
      prefer: 'return=representation',
      adminSessionToken: token,
    });
    return { success: true, clearedCount: rows.length };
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

    const probe = await probeBackendAvailability();
    if (probe.available) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', cleanFolder);

      const { ok, data, backendUnavailable } = await adminApiFetch<any>('/api/admin/upload', {
        method: 'POST',
        body: formData,
      });
      if (!backendUnavailable) {
        if (!ok || !data?.url) {
          throw new Error(data?.error || 'Image upload failed.');
        }
        return { url: data.url, storage: 'supabase-storage' };
      }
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
    const probe = await probeBackendAvailability();
    if (probe.available) {
      const { ok, data, backendUnavailable } = await adminApiFetch<any>(
        '/api/admin/seed-defaults',
        {
          method: 'POST',
          body: '{}',
        }
      );
      if (!backendUnavailable) {
        if (!ok) {
          throw new Error(data?.error || 'Failed to sync default catalog.');
        }
        return { success: true, storageMode: 'supabase' };
      }
    }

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
