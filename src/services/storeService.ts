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
  HERO_IMAGE,
  IMG_MENS_COAT,
  validateCartAgainstCatalog,
} from '../../server/defaults';
import {
  ensureSupabaseClientAsync,
  fetchPublicStorefrontFromSupabase,
  getCurrentCustomerProfile,
  getSupabaseSession,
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

async function adminApiFetch<T = any>(
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  const bearer = getAdminBearerToken();
  if (bearer && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${bearer}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  return { ok: res.ok, status: res.status, data: data as T };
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
        // Fall through to Worker /api/storefront if browser-side VITE_* config is stale or blocked
      }
    }

    const res = await fetch('/api/storefront', { method: 'GET', cache: 'no-store' });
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
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      // Primary path: Worker/Server /api/orders (validates stock/inputs, uses service_role or customer JWT, handles 12/13-arg RPC)
      try {
        const apiRes = await fetch('/api/orders', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          cache: 'no-store',
        });
        const apiData = await apiRes.json().catch(() => null);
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
        // Return definitive validation/stock errors immediately without retrying client RPC
        if (apiRes.status >= 400 && apiRes.status < 500 && apiData?.error) {
          return { success: false, error: String(apiData.error) };
        }
      } catch {
        // Fall through to direct Supabase RPC if /api/orders endpoint is unreachable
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

      const { data: rpcRes, error: rpcErr } = await client.rpc('create_verified_order', {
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
      });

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
        if (!error && data) {
          return data as Order;
        }
      }
      const res = await fetch(
        `/api/orders/lookup?orderNumber=${encodeURIComponent(clean)}`,
        { method: 'GET', cache: 'no-store' }
      );
      if (!res.ok) return null;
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
  // USERNAME & PASSWORD ADMIN AUTHENTICATION (HttpOnly Cookie Session)
  // ------------------------------------------------------------------
  async adminGetStatus(): Promise<AdminStatusResponse> {
    try {
      const { ok, data } = await adminApiFetch<AdminStatusResponse>('/api/admin/status', {
        method: 'GET',
      });
      if (ok && data) {
        return data;
      }
      return {
        needsSetup: false,
        authMode: 'username-password',
        storageMode: 'unconfigured',
        supabaseConfigured: false,
        hasTables: false,
        connectionError: (data as any)?.error || 'Unable to reach admin status service.',
      };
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
    const { ok, data } = await adminApiFetch<{
      success?: boolean;
      sessionToken?: string;
      user?: AdminUserSession;
      error?: string;
    }>('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    if (!ok || !data?.success || !data.user) {
      return { success: false, error: data?.error || 'Unable to complete administrator setup.' };
    }
    if (data.sessionToken) {
      setAdminBearerToken(data.sessionToken);
    }
    return { success: true, user: data.user };
  },

  async adminLoginAsync(
    usernameInput: string,
    passwordInput: string
  ): Promise<{
    success: boolean;
    user?: AdminUserSession;
    error?: string;
  }> {
    const { ok, data } = await adminApiFetch<{
      success?: boolean;
      sessionToken?: string;
      user?: AdminUserSession;
      error?: string;
    }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username: usernameInput, password: passwordInput }),
    });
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
  },

  async verifyAdminSessionAsync(): Promise<{
    valid: boolean;
    user?: AdminUserSession;
    error?: string;
  }> {
    try {
      const { ok, status, data } = await adminApiFetch<{
        valid?: boolean;
        user?: AdminUserSession;
        error?: string;
      }>('/api/admin/session', { method: 'GET' });
      if (!ok || !data?.valid || !data.user) {
        if (status === 401) {
          clearAdminBearerToken();
        }
        return { valid: false, error: data?.error };
      }
      return { valid: true, user: data.user };
    } catch (err: any) {
      return { valid: false, error: err?.message };
    }
  },

  async adminLogoutAsync(): Promise<void> {
    await adminApiFetch('/api/admin/logout', { method: 'POST', body: '{}' }).catch(() => {});
    clearAdminBearerToken();
    purgeLegacyBrowserStoreKeys();
  },

  async adminChangePasswordAsync(
    currentPassword: string,
    newPassword?: string,
    newUsername?: string
  ): Promise<{ success: boolean; user?: AdminUserSession; error?: string }> {
    const { ok, data } = await adminApiFetch<{
      success?: boolean;
      sessionToken?: string;
      user?: AdminUserSession;
      error?: string;
    }>('/api/admin/change-password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword,
        newPassword: newPassword || undefined,
        newUsername: newUsername || undefined,
      }),
    });
    if (!ok || !data?.success) {
      return { success: false, error: data?.error || 'Failed to update credentials.' };
    }
    if (data.sessionToken) {
      setAdminBearerToken(data.sessionToken);
    }
    return { success: true, user: data.user };
  },

  async adminGetDashboardAsync(): Promise<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    orders: Order[];
    statistics: AdminStatistics;
    storageMode: 'supabase';
  }> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/dashboard', { method: 'GET' });
    if (!ok) {
      throw new Error(data?.error || 'Failed to load dashboard data from Supabase.');
    }
    return data;
  },

  async adminSaveSettingsAsync(
    newSettings: Partial<WebsiteSettings>
  ): Promise<{ settings: WebsiteSettings; warning?: string }> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(newSettings),
    });
    if (!ok) {
      throw new Error(data?.error || 'Failed to save website settings to Supabase.');
    }
    return data;
  },

  async adminSaveProductAsync(product: Partial<Product>): Promise<Product> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify(product),
    });
    if (!ok || !data?.product) {
      throw new Error(data?.error || 'Failed to save product to Supabase.');
    }
    return data.product;
  },

  async adminDeleteProductAsync(id: string): Promise<{ success: boolean }> {
    const { ok, data } = await adminApiFetch<any>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!ok) {
      throw new Error(data?.error || 'Failed to delete product.');
    }
    return { success: true };
  },

  async adminSaveCategoryAsync(category: Partial<Category>): Promise<Category> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(category),
    });
    if (!ok || !data?.category) {
      throw new Error(data?.error || 'Failed to save category to Supabase.');
    }
    return data.category;
  },

  async adminReorderCategoriesAsync(categoryIds: string[]): Promise<{ success: boolean }> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/categories/reorder', {
      method: 'POST',
      body: JSON.stringify({ categoryIds }),
    });
    if (!ok) {
      throw new Error(data?.error || 'Failed to reorder categories.');
    }
    return { success: true };
  },

  async adminDeleteCategoryAsync(
    id: string,
    reassignToId?: string
  ): Promise<{ success: boolean }> {
    const { ok, data } = await adminApiFetch<any>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ reassignToId }),
      }
    );
    if (!ok) {
      throw new Error(data?.error || 'Failed to delete category.');
    }
    return { success: true };
  },

  async adminUpdateOrderStatusAsync(
    orderId: string,
    status: OrderStatus,
    note?: string
  ): Promise<{ success: boolean; order?: Order; error?: string }> {
    const { ok, data } = await adminApiFetch<any>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      }
    );
    if (!ok || !data?.success) {
      return { success: false, error: data?.error || 'Failed to update order status.' };
    }
    return { success: true, order: data.order };
  },

  async adminClearDemoOrdersAsync(): Promise<{ success: boolean; clearedCount: number }> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/orders/demo', {
      method: 'DELETE',
    });
    if (!ok) {
      throw new Error(data?.error || 'Failed to clear demo orders.');
    }
    return { success: true, clearedCount: Number(data?.clearedCount || 0) };
  },

  async adminUploadImageAsync(
    file: File,
    folder = 'uploads'
  ): Promise<{ url: string; storage: 'supabase-storage' }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    const { ok, data } = await adminApiFetch<any>('/api/admin/upload', {
      method: 'POST',
      body: formData,
    });
    if (!ok || !data?.url) {
      throw new Error(data?.error || 'Image upload failed.');
    }
    return { url: data.url, storage: 'supabase-storage' };
  },

  async adminSeedDefaultsAsync(): Promise<{ success: boolean; storageMode: 'supabase' }> {
    const { ok, data } = await adminApiFetch<any>('/api/admin/seed-defaults', {
      method: 'POST',
      body: '{}',
    });
    if (!ok) {
      throw new Error(data?.error || 'Failed to sync default catalog.');
    }
    return { success: true, storageMode: 'supabase' };
  },
};
