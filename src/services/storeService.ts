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
  fetchPublicStorefrontFromSupabase,
  isSupabaseConfigured,
} from '../lib/supabase';

export const HERO_IMAGE = '/hero_fashion_atelier_1791716726410.jpg';
export const DEFAULT_HERO_IMAGES: string[] = [
  '/hero_fashion_atelier_1791716726410.jpg',
  'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=80',
];

export interface AdminUserSession {
  username: string;
  role: 'admin';
  mustChangePassword: boolean;
}

export interface AdminStatusResponse {
  needsSetup: boolean;
  hasAdmin: boolean;
  hasBootstrapEnv: boolean;
  storageMode: 'supabase' | 'memory';
  supabaseConfigured: boolean;
  hasTables: boolean;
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

// Strictly in-memory session token (never stored in localStorage/sessionStorage)
let inMemoryAdminToken: string | null = null;

// Clean any legacy localStorage store caches so visitors never see stale browser-only edits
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

async function apiJson<T>(
  url: string,
  init: RequestInit = {},
  withAdminAuth = false
): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (withAdminAuth && inMemoryAdminToken) {
    headers.set('Authorization', `Bearer ${inMemoryAdminToken}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
    cache: 'no-store',
  });

  const text = await res.text();
  let data: any = null;
  let parseError = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      parseError = true;
      data = { error: text };
    }
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && (data.error || data.message)) ||
      `Request failed (${res.status})`;
    throw new Error(String(msg));
  }

  if (parseError) {
    throw new Error('Server returned an unexpected non-JSON response.');
  }

  return data as T;
}

export const StoreService = {
  setAdminToken(token: string | null): void {
    inMemoryAdminToken = token;
  },

  getAdminToken(): string | null {
    return inMemoryAdminToken;
  },

  async getStorefrontAsync(): Promise<{
    settings: WebsiteSettings;
    categories: Category[];
    products: Product[];
    source: 'supabase' | 'memory';
    warning?: string;
  }> {
    const data = await apiJson<{
      settings?: Partial<WebsiteSettings>;
      categories?: Category[];
      products?: Product[];
      source?: 'supabase' | 'memory';
      warning?: string;
    }>('/api/storefront', { method: 'GET' });

    let source: 'supabase' | 'memory' = data?.source === 'supabase' ? 'supabase' : 'memory';
    let rawSettings = data?.settings;
    let rawCategories = Array.isArray(data?.categories) ? data.categories : [];
    let rawProducts = Array.isArray(data?.products) ? data.products : [];

    // If Worker/server secrets aren't set yet, still fetch live public catalog via Vite's publishable Supabase client
    if (source === 'memory' && isSupabaseConfigured()) {
      try {
        const direct = await fetchPublicStorefrontFromSupabase();
        if (direct) {
          source = 'supabase';
          if (direct.settings) rawSettings = direct.settings;
          if (direct.categories.length > 0 || direct.settings) rawCategories = direct.categories;
          if (direct.products.length > 0 || direct.settings) rawProducts = direct.products;
        }
      } catch {
        // retain server response cleanly
      }
    }

    const safeSettings: WebsiteSettings = {
      ...INITIAL_EMPTY_SETTINGS,
      ...(rawSettings || {}),
    };
    if (!Array.isArray(safeSettings.heroImages) || safeSettings.heroImages.length === 0) {
      safeSettings.heroImages = safeSettings.heroImage
        ? [safeSettings.heroImage]
        : [...DEFAULT_HERO_IMAGES];
    }

    return {
      settings: safeSettings,
      categories: rawCategories,
      products: rawProducts,
      source,
      warning: data?.warning,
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
    return apiJson('/api/checkout/validate', {
      method: 'POST',
      body: JSON.stringify({ items, deliveryZone: selectedDeliveryZone }),
    });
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
      return await apiJson<{ success: boolean; order?: Order; error?: string }>(
        '/api/orders',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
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
      const data = await apiJson<{ order: Order }>(
        `/api/orders/lookup?orderNumber=${encodeURIComponent(clean)}`,
        { method: 'GET' }
      );
      return data.order || null;
    } catch {
      return null;
    }
  },

  async adminGetStatus(): Promise<AdminStatusResponse> {
    return apiJson<AdminStatusResponse>('/api/admin/status', { method: 'GET' });
  },

  async adminSetup(
    username: string,
    password: string
  ): Promise<{
    success: boolean;
    token?: string;
    user?: AdminUserSession;
    error?: string;
  }> {
    try {
      const data = await apiJson<{
        success: boolean;
        token?: string;
        user?: AdminUserSession;
        error?: string;
      }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      if (data.success && data.token) {
        inMemoryAdminToken = data.token;
      }
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Setup failed.' };
    }
  },

  async adminLoginAsync(
    usernameInput: string,
    passwordInput: string
  ): Promise<{
    success: boolean;
    token?: string;
    user?: AdminUserSession;
    needsSetup?: boolean;
    error?: string;
  }> {
    try {
      const data = await apiJson<{
        success: boolean;
        token?: string;
        user?: AdminUserSession;
        needsSetup?: boolean;
        error?: string;
      }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username: usernameInput, password: passwordInput }),
      });
      if (data.success && data.token) {
        inMemoryAdminToken = data.token;
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Invalid administrator credentials.',
      };
    }
  },

  async verifyAdminSessionAsync(token?: string): Promise<{
    valid: boolean;
    user?: AdminUserSession;
  }> {
    if (token) inMemoryAdminToken = token;
    if (!inMemoryAdminToken) return { valid: false };
    try {
      return await apiJson<{ valid: boolean; user?: AdminUserSession }>(
        '/api/admin/session',
        { method: 'GET' },
        true
      );
    } catch {
      return { valid: false };
    }
  },

  adminLogout(): void {
    inMemoryAdminToken = null;
    purgeLegacyBrowserStoreKeys();
  },

  async adminChangePasswordAsync(
    currentPassword: string,
    newPassword: string,
    newUsername?: string
  ): Promise<{ success: boolean; token?: string; user?: AdminUserSession; error?: string }> {
    try {
      const data = await apiJson<{
        success: boolean;
        token?: string;
        user?: AdminUserSession;
        error?: string;
      }>(
        '/api/admin/change-password',
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword, newUsername }),
        },
        true
      );
      if (data.success && data.token) {
        inMemoryAdminToken = data.token;
      }
      return data;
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
    storageMode: 'supabase' | 'memory';
  }> {
    return apiJson('/api/admin/dashboard', { method: 'GET' }, true);
  },

  async adminSaveSettingsAsync(
    newSettings: Partial<WebsiteSettings>
  ): Promise<{ settings: WebsiteSettings; warning?: string }> {
    return apiJson(
      '/api/admin/settings',
      {
        method: 'PUT',
        body: JSON.stringify(newSettings),
      },
      true
    );
  },

  async adminSaveProductAsync(product: Partial<Product>): Promise<Product> {
    const data = await apiJson<{ product: Product }>(
      '/api/admin/products',
      {
        method: 'POST',
        body: JSON.stringify(product),
      },
      true
    );
    return data.product;
  },

  async adminDeleteProductAsync(id: string): Promise<{ success: boolean }> {
    return apiJson(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true
    );
  },

  async adminSaveCategoryAsync(category: Partial<Category>): Promise<Category> {
    const data = await apiJson<{ category: Category }>(
      '/api/admin/categories',
      {
        method: 'POST',
        body: JSON.stringify(category),
      },
      true
    );
    return data.category;
  },

  async adminReorderCategoriesAsync(categoryIds: string[]): Promise<{ success: boolean }> {
    return apiJson(
      '/api/admin/categories/reorder',
      {
        method: 'POST',
        body: JSON.stringify({ categoryIds }),
      },
      true
    );
  },

  async adminDeleteCategoryAsync(
    id: string,
    reassignToId?: string
  ): Promise<{ success: boolean }> {
    return apiJson(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ reassignToId }),
      },
      true
    );
  },

  async adminUpdateOrderStatusAsync(
    orderId: string,
    status: OrderStatus,
    note?: string
  ): Promise<{ success: boolean; order?: Order; error?: string }> {
    try {
      return await apiJson(
        `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, note }),
        },
        true
      );
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update order status.' };
    }
  },

  async adminClearDemoOrdersAsync(): Promise<{ success: boolean; clearedCount: number }> {
    return apiJson('/api/admin/orders/demo', { method: 'DELETE' }, true);
  },

  async adminUploadImageAsync(
    file: File,
    folder = 'uploads'
  ): Promise<{ url: string; storage: 'supabase-storage' | 'memory-preview' }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    return apiJson(
      '/api/admin/upload',
      {
        method: 'POST',
        body: formData,
      },
      true
    );
  },

  async adminSeedDefaultsAsync(): Promise<{ success: boolean; storageMode: string }> {
    return apiJson('/api/admin/seed-defaults', { method: 'POST' }, true);
  },
};
