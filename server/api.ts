import type {
  AdminStatistics,
  CartItem,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  Product,
  WebsiteSettings,
} from '../src/types';
import {
  createInitialStore,
  HERO_IMAGE,
  IMG_MENS_COAT,
  mapSupabaseCategoryRow,
  mapSupabaseOrderRow,
  mapSupabaseProductRow,
  mapSupabaseSettingsRow,
  normalizeImageUrl,
  sanitizeImageUrl,
  sanitizeLinkUrl,
  type StoredDatabase,
} from './defaults';

export type EnvRecord = Record<string, string | undefined>;

interface ResolvedConfig {
  supabaseUrl: string;
  supabaseUrlError: string;
  supabaseAnonKey: string;
  supabaseServiceKey: string;
  supabaseConfigured: boolean;
  bootstrapUsername: string;
  bootstrapPassword: string;
  sessionSecret: string;
  ephemeralSecret: boolean;
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const NO_CACHE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

// Shared in-memory store used when Supabase credentials are not configured (e.g. local preview)
let memoryStore: StoredDatabase | null = null;
let ephemeralSessionSecret: string | null = null;

function getMemoryStore(): StoredDatabase {
  if (!memoryStore) {
    memoryStore = createInitialStore();
  }
  return memoryStore;
}

function isPlaceholder(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return (
    !lower ||
    lower.includes('your-project') ||
    lower.includes('your-') ||
    lower.includes('your_') ||
    lower.includes('placeholder') ||
    lower === 'change-me-immediately' ||
    lower.includes('replace-with-') ||
    lower.startsWith('my_') ||
    lower === 'https://supabase.co'
  );
}

function getEphemeralSecret(): string {
  if (!ephemeralSessionSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralSessionSecret = bytesToHex(bytes);
  }
  return ephemeralSessionSecret;
}

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isValidPublicHostname(hostname: string): boolean {
  if (!hostname || hostname.startsWith('.') || hostname.endsWith('.')) return false;
  if (hostname.toLowerCase().endsWith('.supabase')) return false;
  const labels = hostname.split('.');
  return labels.length >= 2 && labels.every((lbl) => lbl.length > 0);
}

function buildSupabaseAuthHeaders(key: string): Record<string, string> {
  if (key.startsWith('sb_secret_') || key.startsWith('sb_publishable_')) {
    return { apikey: key };
  }
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
  };
}

function resolveConfig(env: EnvRecord): ResolvedConfig {
  const rawUrl = cleanEnvValue(env.SUPABASE_URL || env.VITE_SUPABASE_URL)
    .replace(/\/+$/, '')
    .replace(/\.+$/, '');
  const rawAnon = cleanEnvValue(
    env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY
  );
  const rawService = cleanEnvValue(env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY);
  const rawBootUser = cleanEnvValue(env.ADMIN_BOOTSTRAP_USERNAME);
  const rawBootPass = cleanEnvValue(env.ADMIN_BOOTSTRAP_PASSWORD);
  const rawSessionSecret = cleanEnvValue(env.ADMIN_SESSION_SECRET);

  let validUrl = false;
  let urlError = '';
  if (rawUrl && !isPlaceholder(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        urlError = 'Supabase URL must start with https://';
      } else if (!isValidPublicHostname(parsed.hostname)) {
        urlError = `Invalid Supabase hostname "${parsed.hostname}" (check for missing ".co" suffix, e.g. https://<project-ref>.supabase.co).`;
      } else {
        validUrl = true;
      }
    } catch {
      urlError = 'Configured SUPABASE_URL / VITE_SUPABASE_URL is not a valid URL.';
    }
  }

  const validService = Boolean(rawService && !isPlaceholder(rawService) && rawService.length >= 20);
  const validBootPass = Boolean(rawBootPass && !isPlaceholder(rawBootPass) && rawBootPass.length >= 8);
  const hasSessionSecret = Boolean(rawSessionSecret && !isPlaceholder(rawSessionSecret) && rawSessionSecret.length >= 16);

  return {
    supabaseUrl: validUrl ? rawUrl : '',
    supabaseUrlError: urlError,
    supabaseAnonKey: !isPlaceholder(rawAnon) ? rawAnon : '',
    supabaseServiceKey: validService ? rawService : '',
    supabaseConfigured: validUrl && validService,
    bootstrapUsername: rawBootUser && !isPlaceholder(rawBootUser) ? rawBootUser : 'admin',
    bootstrapPassword: validBootPass ? rawBootPass : '',
    sessionSecret: hasSessionSecret ? rawSessionSecret : getEphemeralSecret(),
    ephemeralSecret: !hasSessionSecret,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: NO_CACHE_HEADERS,
  });
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('pbkdf2_sha256$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const salt = hexToBytes(parts[1]);
  const expected = hexToBytes(parts[2]);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return constantTimeEqual(new Uint8Array(derived), expected);
}

interface TokenPayload {
  u: string;
  r: 'admin';
  mcp: boolean;
  exp: number;
}

async function signAdminToken(payload: TokenPayload, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const payloadBytes = enc.encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

async function verifyAdminToken(token: string, secret: string): Promise<TokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      enc.encode(payloadB64)
    );
    if (!valid) return null;

    const jsonStr = new TextDecoder().decode(fromBase64Url(payloadB64));
    const parsed = JSON.parse(jsonStr) as TokenPayload;
    if (!parsed || !parsed.u || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

class SupabaseHttpError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function supabaseRest<T = any>(
  cfg: ResolvedConfig,
  path: string,
  init: {
    method?: string;
    body?: unknown;
    prefer?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...buildSupabaseAuthHeaders(cfg.supabaseServiceKey),
    'Content-Type': 'application/json',
  };
  if (init.prefer) {
    headers['Prefer'] = init.prefer;
  }

  let res: Response;
  try {
    res = await fetch(`${cfg.supabaseUrl}/rest/v1${path}`, {
      method: init.method || 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (networkErr: any) {
    const causeCode = networkErr?.cause?.code || networkErr?.cause?.errors?.[0]?.code || '';
    let host = cfg.supabaseUrl;
    try {
      host = new URL(cfg.supabaseUrl).hostname;
    } catch {
      // keep raw host fallback
    }
    const reason =
      causeCode === 'ENOTFOUND'
        ? `Supabase host "${host}" could not be resolved (DNS ENOTFOUND). Verify your Project URL in Supabase Dashboard -> Project Settings -> API and check whether the project was paused, deleted, or mistyped.`
        : `Unable to reach Supabase host "${host}" (${causeCode || networkErr?.message || 'network error'}).`;
    const wrapped = new SupabaseHttpError(reason, 502, causeCode || 'NETWORK_ERROR');
    (wrapped as any).cause = networkErr?.cause;
    throw wrapped;
  }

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
    const msg =
      (data && typeof data === 'object' && (data.message || data.error_description || data.hint)) ||
      `Supabase REST error (${res.status})`;
    const code = data && typeof data === 'object' ? data.code : undefined;
    throw new SupabaseHttpError(String(msg), res.status, code);
  }

  return data as T;
}

const numericSchemaCache = new Map<string, boolean>();

async function supabaseRestPublic<T = any>(cfg: ResolvedConfig, path: string): Promise<T> {
  const key = cfg.supabaseAnonKey;
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1${path}`, {
    method: 'GET',
    headers: {
      ...buildSupabaseAuthHeaders(key),
      'Content-Type': 'application/json',
    },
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
    const msg =
      (data && typeof data === 'object' && (data.message || data.error_description || data.hint)) ||
      `Supabase public REST error (${res.status})`;
    const code = data && typeof data === 'object' ? data.code : undefined;
    throw new SupabaseHttpError(String(msg), res.status, code);
  }
  return data as T;
}

async function detectNumericPkSchema(cfg: ResolvedConfig): Promise<boolean> {
  if (!cfg.supabaseConfigured || !cfg.supabaseUrl) return false;
  const cached = numericSchemaCache.get(cfg.supabaseUrl);
  if (cached !== undefined) return cached;
  try {
    await supabaseRest(cfg, '/products?select=id&id=eq.not_a_numeric_id&limit=1');
    numericSchemaCache.set(cfg.supabaseUrl, false);
    return false;
  } catch (err: any) {
    const isBigintErr =
      err?.code === '22P02' || String(err?.message || '').toLowerCase().includes('bigint');
    if (isBigintErr) {
      numericSchemaCache.set(cfg.supabaseUrl, true);
      return true;
    }
    return false;
  }
}

function buildSettingsDbPayload(s: WebsiteSettings): Record<string, unknown> {
  const heroImgs =
    Array.isArray(s.heroImages) && s.heroImages.length > 0
      ? s.heroImages.map((u) => sanitizeImageUrl(u)).filter(Boolean)
      : s.heroImage
      ? [sanitizeImageUrl(s.heroImage)].filter(Boolean)
      : [HERO_IMAGE];

  const primaryHero = heroImgs[0] || sanitizeImageUrl(s.heroImage, HERO_IMAGE) || HERO_IMAGE;

  return {
    id: 1,
    shop_name: String(s.shopName || 'FASHIONFLOW PRO').trim(),
    logo_url: sanitizeImageUrl(s.logoUrl, ''),
    announcement_text: String(s.announcementText || ''),
    hero_image: primaryHero,
    hero_images: heroImgs,
    hero_autoplay: s.heroAutoplay !== false,
    hero_interval_seconds: Math.max(1, Math.min(30, Number(s.heroIntervalSeconds) || 3)),
    hero_image_position: ['center', 'top', 'bottom', 'left', 'right'].includes(s.heroImagePosition)
      ? s.heroImagePosition
      : 'center',
    hero_overlay_opacity: Math.max(10, Math.min(90, Number(s.heroOverlayOpacity) || 40)),
    hero_headline: String(s.heroHeadline || ''),
    hero_subtitle: String(s.heroSubtitle || ''),
    hero_primary_button_text: String(s.heroPrimaryButtonText || 'Shop Collection'),
    hero_primary_button_link: sanitizeLinkUrl(s.heroPrimaryButtonLink, '#shop'),
    hero_secondary_button_text: String(s.heroSecondaryButtonText || 'Explore Lookbook'),
    hero_secondary_button_link: sanitizeLinkUrl(s.heroSecondaryButtonLink, '#craftsmanship'),
    show_secondary_button: Boolean(s.showSecondaryButton),
    featured_section_title: String(s.featuredSectionTitle || ''),
    featured_section_subtitle: String(s.featuredSectionSubtitle || ''),
    show_editorial_section: Boolean(s.showEditorialSection),
    editorial_title: String(s.editorialTitle || ''),
    editorial_text: String(s.editorialText || ''),
    contact_phone: String(s.contactPhone || ''),
    contact_email: String(s.contactEmail || ''),
    contact_address: String(s.contactAddress || ''),
    instagram_url: sanitizeLinkUrl(s.instagramUrl, ''),
    facebook_url: sanitizeLinkUrl(s.facebookUrl, ''),
    pinterest_url: sanitizeLinkUrl(s.pinterestUrl, ''),
    footer_text: String(s.footerText || ''),
    shipping_fee: Math.max(0, Number(s.shippingFee) || 0),
    free_shipping_threshold: Math.max(0, Number(s.freeShippingThreshold) || 0),
    enable_delivery_fee: s.enableDeliveryFee !== false,
    delivery_fee_in_dhaka: Math.max(0, Number(s.deliveryFeeInDhaka ?? 100)),
    delivery_fee_out_of_dhaka: Math.max(0, Number(s.deliveryFeeOutOfDhaka ?? 120)),
    delivery_in_dhaka_label: String(s.deliveryInDhakaLabel || 'In Dhaka'),
    delivery_out_of_dhaka_label: String(s.deliveryOutOfDhakaLabel || 'Out of Dhaka'),
    delivery_info: String(s.deliveryInfo || ''),
    return_policy: String(s.returnPolicy || ''),
    currency_symbol: String(s.currencySymbol || '$'),
    updated_at: new Date().toISOString(),
  };
}

function buildProductDbPayload(p: Product, omitId = false): Record<string, unknown> {
  const safeImages = (Array.isArray(p.images) ? p.images : [])
    .map((u) => sanitizeImageUrl(u))
    .filter(Boolean);

  const payload: Record<string, unknown> = {
    name: p.name.trim(),
    sku: p.sku.trim(),
    description: p.description || '',
    price: Math.max(0, Number(p.price) || 0),
    original_price:
      p.originalPrice != null && Number(p.originalPrice) >= Number(p.price)
        ? Number(p.originalPrice)
        : null,
    stock: Math.max(0, Math.floor(Number(p.stock) || 0)),
    images: safeImages.length > 0 ? safeImages : [HERO_IMAGE],
    category_ids: Array.isArray(p.categoryIds) ? p.categoryIds : [],
    sizes: Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes : ['Standard'],
    colors: Array.isArray(p.colors) ? p.colors : [],
    featured: Boolean(p.featured),
    new_arrival: Boolean(p.newArrival),
    on_sale: Boolean(p.onSale),
    published: Boolean(p.published),
    is_demo: Boolean(p.isDemo),
    created_at: p.createdAt || new Date().toISOString(),
    updated_at: p.updatedAt || new Date().toISOString(),
  };

  if (!omitId) {
    payload.id = p.id;
  }
  return payload;
}

function buildCategoryDbPayload(c: Category, omitId = false): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: c.name.trim(),
    slug: c.slug.trim(),
    description: c.description || '',
    image: sanitizeImageUrl(c.image, IMG_MENS_COAT) || IMG_MENS_COAT,
    display_order: Number(c.displayOrder) || 0,
    featured: Boolean(c.featured),
    updated_at: new Date().toISOString(),
  };
  if (!omitId) {
    payload.id = c.id;
  }
  return payload;
}

async function seedDefaultCatalogToSupabase(cfg: ResolvedConfig): Promise<void> {
  const defaults = createInitialStore();
  const isNumericPk = await detectNumericPkSchema(cfg);

  await supabaseRest(cfg, '/website_settings?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: buildSettingsDbPayload(defaults.settings),
  });

  if (isNumericPk) {
    await supabaseRest(cfg, '/categories?on_conflict=slug', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: defaults.categories.map((c) => buildCategoryDbPayload(c, true)),
    });
    const catRows = await supabaseRest<any[]>(cfg, '/categories?select=id,slug');
    const slugToDbId = new Map<string, string>();
    for (const row of catRows) {
      if (row.slug) slugToDbId.set(String(row.slug), String(row.id));
    }
    const legacyIdToDbId = new Map<string, string>();
    for (const defCat of defaults.categories) {
      const mapped = slugToDbId.get(defCat.slug);
      if (mapped) legacyIdToDbId.set(defCat.id, mapped);
    }

    await supabaseRest(cfg, '/products?on_conflict=sku', {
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
    });
    return;
  }

  await supabaseRest(cfg, '/categories?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: defaults.categories.map((c) => buildCategoryDbPayload(c, false)),
  });
  await supabaseRest(cfg, '/products?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: defaults.products.map((p) => buildProductDbPayload(p, false)),
  });
}

async function loadStoreFromBackend(
  cfg: ResolvedConfig,
  includeAllProducts: boolean
): Promise<{
  settings: WebsiteSettings;
  categories: Category[];
  products: Product[];
  source: 'supabase' | 'memory';
}> {
  if (cfg.supabaseConfigured) {
    const [settingsRows, categoryRows, productRows] = await Promise.all([
      supabaseRest<any[]>(cfg, '/website_settings?select=*&id=eq.1&limit=1'),
      supabaseRest<any[]>(cfg, '/categories?select=*&order=display_order.asc'),
      supabaseRest<any[]>(
        cfg,
        includeAllProducts
          ? '/products?select=*&order=created_at.desc'
          : '/products?select=*&published=eq.true&order=created_at.desc'
      ),
    ]);

    // Auto-seed once ONLY if the fresh Supabase database is completely empty across all core tables
    if (
      settingsRows.length === 0 &&
      categoryRows.length === 0 &&
      productRows.length === 0
    ) {
      await seedDefaultCatalogToSupabase(cfg);
      const [s2, c2, p2] = await Promise.all([
        supabaseRest<any[]>(cfg, '/website_settings?select=*&id=eq.1&limit=1'),
        supabaseRest<any[]>(cfg, '/categories?select=*&order=display_order.asc'),
        supabaseRest<any[]>(
          cfg,
          includeAllProducts
            ? '/products?select=*&order=created_at.desc'
            : '/products?select=*&published=eq.true&order=created_at.desc'
        ),
      ]);
      const fallback = createInitialStore().settings;
      return {
        settings: s2[0] ? mapSupabaseSettingsRow(s2[0]) : fallback,
        categories: c2.map(mapSupabaseCategoryRow),
        products: p2.map(mapSupabaseProductRow),
        source: 'supabase',
      };
    }

    const fallbackSettings = createInitialStore().settings;
    return {
      settings: settingsRows[0] ? mapSupabaseSettingsRow(settingsRows[0]) : fallbackSettings,
      categories: categoryRows.map(mapSupabaseCategoryRow),
      products: productRows.map(mapSupabaseProductRow),
      source: 'supabase',
    };
  }

  // Public read-only storefront fallback when only VITE_SUPABASE_PUBLISHABLE_KEY is configured
  if (!includeAllProducts && cfg.supabaseUrl && cfg.supabaseAnonKey) {
    const [settingsRows, categoryRows, productRows] = await Promise.all([
      supabaseRestPublic<any[]>(cfg, '/website_settings?select=*&id=eq.1&limit=1'),
      supabaseRestPublic<any[]>(cfg, '/categories?select=*&order=display_order.asc'),
      supabaseRestPublic<any[]>(cfg, '/products?select=*&published=eq.true&order=created_at.desc'),
    ]);
    if (
      settingsRows.length > 0 ||
      categoryRows.length > 0 ||
      productRows.length > 0
    ) {
      const fallbackSettings = createInitialStore().settings;
      return {
        settings: settingsRows[0] ? mapSupabaseSettingsRow(settingsRows[0]) : fallbackSettings,
        categories: categoryRows.map(mapSupabaseCategoryRow),
        products: productRows.map(mapSupabaseProductRow),
        source: 'supabase',
      };
    }
  }

  const mem = getMemoryStore();
  return {
    settings: mem.settings,
    categories: [...mem.categories].sort((a, b) => a.displayOrder - b.displayOrder),
    products: includeAllProducts
      ? mem.products
      : mem.products.filter((p) => p.published),
    source: 'memory',
  };
}

function computeDeliveryFee(
  settings: WebsiteSettings,
  selectedDeliveryZone?: string
): { shippingFee: number; deliveryZone: string; isDeliveryFeeEnabled: boolean } {
  const isFeeEnabled = settings.enableDeliveryFee !== false;
  if (!isFeeEnabled) {
    return { shippingFee: 0, deliveryZone: 'Free Delivery', isDeliveryFeeEnabled: false };
  }

  const isOutOfDhaka =
    selectedDeliveryZone === 'out_of_dhaka' ||
    selectedDeliveryZone === 'Out of Dhaka' ||
    (Boolean(settings.deliveryOutOfDhakaLabel) &&
      selectedDeliveryZone === settings.deliveryOutOfDhakaLabel);

  if (isOutOfDhaka) {
    return {
      shippingFee: Number(settings.deliveryFeeOutOfDhaka ?? 120),
      deliveryZone: settings.deliveryOutOfDhakaLabel || 'Out of Dhaka',
      isDeliveryFeeEnabled: true,
    };
  }

  return {
    shippingFee: Number(settings.deliveryFeeInDhaka ?? 100),
    deliveryZone: settings.deliveryInDhakaLabel || 'In Dhaka',
    isDeliveryFeeEnabled: true,
  };
}

function validateCartAgainstCatalog(
  items: CartItem[],
  products: Product[],
  settings: WebsiteSettings,
  selectedDeliveryZone?: string
) {
  const validatedItems: OrderItem[] = [];
  const errors: string[] = [];
  const { shippingFee, deliveryZone, isDeliveryFeeEnabled } = computeDeliveryFee(
    settings,
    selectedDeliveryZone
  );

  if (!Array.isArray(items) || items.length === 0) {
    return {
      valid: false,
      errors: ['No garments selected for checkout.'],
      items: [] as OrderItem[],
      subtotal: 0,
      shippingFee,
      total: shippingFee,
      freeShippingThreshold: settings.freeShippingThreshold,
      currencySymbol: settings.currencySymbol,
      deliveryZone,
      isDeliveryFeeEnabled,
    };
  }

  for (const item of items) {
    const prod = products.find((p) => p.id === item.productId && p.published);
    if (!prod) {
      errors.push(`A selected item (${item.productId}) is no longer available.`);
      continue;
    }

    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    if (prod.stock <= 0) {
      errors.push(`"${prod.name}" is currently sold out.`);
      continue;
    }
    if (qty > prod.stock) {
      errors.push(`Only ${prod.stock} unit(s) of "${prod.name}" remain in inventory.`);
    }

    const selectedSize =
      item.size && prod.sizes.includes(item.size)
        ? item.size
        : prod.sizes[0] || 'Standard';

    const validColors = prod.colors.map((c) => c.name);
    const selectedColor =
      item.color && validColors.includes(item.color)
        ? item.color
        : prod.colors[0]?.name || 'Default';

    const actualQty = Math.min(qty, prod.stock);
    const unitPrice = Number(prod.price);
    const lineTotal = Number((unitPrice * actualQty).toFixed(2));

    validatedItems.push({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku,
      image: normalizeImageUrl(prod.images[0]) || HERO_IMAGE,
      size: selectedSize,
      color: selectedColor,
      quantity: actualQty,
      unitPrice,
      lineTotal,
    });
  }

  const subtotal = Number(
    validatedItems.reduce((acc, i) => acc + i.lineTotal, 0).toFixed(2)
  );
  const total = Number((subtotal + shippingFee).toFixed(2));

  return {
    valid: errors.length === 0 && validatedItems.length > 0,
    errors,
    items: validatedItems,
    subtotal,
    shippingFee,
    total,
    freeShippingThreshold: settings.freeShippingThreshold,
    currencySymbol: settings.currencySymbol,
    deliveryZone,
    isDeliveryFeeEnabled,
  };
}

function maskCustomerName(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Customer';
  return parts
    .map((part) => {
      if (part.length <= 1) return '*';
      if (part.length === 2) return `${part[0]}*`;
      return `${part[0]}${'*'.repeat(Math.min(4, part.length - 2))}${part[part.length - 1]}`;
    })
    .join(' ');
}

function computeStatistics(products: Product[], orders: Order[]): AdminStatistics {
  const realOrders = orders.filter((o) => !o.isDemo);
  const demoOrders = orders.filter((o) => o.isDemo);

  const realSales = realOrders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

  const demoSales = demoOrders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + o.total, 0);

  const lowStock = products.filter((p) => p.stock <= 5);

  return {
    totalOrders: orders.length,
    realOrdersCount: realOrders.length,
    demoOrdersCount: demoOrders.length,
    totalSales: Number((realSales + demoSales).toFixed(2)),
    realSales: Number(realSales.toFixed(2)),
    demoSales: Number(demoSales.toFixed(2)),
    pendingOrders: orders.filter((o) => o.status === 'Pending').length,
    totalProducts: products.length,
    publishedProducts: products.filter((p) => p.published).length,
    lowStockProducts: lowStock,
    recentOrders: orders.slice(0, 10),
  };
}

async function getAdminRecord(cfg: ResolvedConfig): Promise<{
  id?: string;
  username: string;
  passwordHash: string;
  mustChangePassword: boolean;
} | null> {
  if (cfg.supabaseConfigured) {
    const rows = await supabaseRest<any[]>(
      cfg,
      '/admin_users?select=id,username,password_hash,must_change_password&order=created_at.asc&limit=1'
    );
    if (rows.length === 0) return null;
    return {
      id: rows[0].id,
      username: rows[0].username,
      passwordHash: rows[0].password_hash,
      mustChangePassword: Boolean(rows[0].must_change_password),
    };
  }
  const mem = getMemoryStore();
  if (!mem.admin) return null;
  return {
    username: mem.admin.username,
    passwordHash: mem.admin.passwordHash,
    mustChangePassword: mem.admin.mustChangePassword,
  };
}

async function saveAdminRecord(
  cfg: ResolvedConfig,
  record: {
    id?: string;
    username: string;
    passwordHash: string;
    mustChangePassword: boolean;
  }
): Promise<void> {
  const now = new Date().toISOString();
  if (cfg.supabaseConfigured) {
    if (record.id) {
      await supabaseRest(cfg, `/admin_users?id=eq.${encodeURIComponent(record.id)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: {
          username: record.username,
          password_hash: record.passwordHash,
          must_change_password: record.mustChangePassword,
          last_login_at: now,
          updated_at: now,
        },
      });
    } else {
      await supabaseRest(cfg, '/admin_users', {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          username: record.username,
          password_hash: record.passwordHash,
          role: 'admin',
          must_change_password: record.mustChangePassword,
          last_login_at: now,
          updated_at: now,
        },
      });
    }
    return;
  }

  const mem = getMemoryStore();
  mem.admin = {
    username: record.username,
    passwordHash: record.passwordHash,
    mustChangePassword: record.mustChangePassword,
    lastUpdated: now,
  };
}

async function requireAdmin(
  request: Request,
  cfg: ResolvedConfig
): Promise<{ username: string; role: 'admin'; mustChangePassword: boolean } | Response> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Administrator authentication required.' }, 401);
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return jsonResponse({ error: 'Administrator authentication required.' }, 401);
  }

  const verified = await verifyAdminToken(token, cfg.sessionSecret);
  if (!verified) {
    return jsonResponse({ error: 'Invalid or expired administrator session.' }, 401);
  }

  const adminRec = await getAdminRecord(cfg);
  if (!adminRec || adminRec.username.toLowerCase() !== verified.u.toLowerCase()) {
    return jsonResponse({ error: 'Administrator account no longer matches active session.' }, 401);
  }

  return {
    username: adminRec.username,
    role: 'admin',
    mustChangePassword: adminRec.mustChangePassword,
  };
}

function validateImageMagicBytes(bytes: Uint8Array, mime: string): boolean {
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
    // ISO BMFF box header: ....ftypavif or ....ftypavis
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

async function parseJsonBody<T = any>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export async function handleApiRequest(request: Request, env: EnvRecord): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const cfg = resolveConfig(env);

  try {
    // ------------------------------------------------------------------
    // 1. HEALTH & DIAGNOSTICS
    // ------------------------------------------------------------------
    if (path === '/api/health' && method === 'GET') {
      const start = Date.now();
      if (!cfg.supabaseConfigured) {
        return jsonResponse({
          ok: !cfg.supabaseUrlError,
          storageMode: 'memory',
          connected: false,
          hasTables: false,
          latencyMs: 0,
          ephemeralSessionSecret: cfg.ephemeralSecret,
          message: cfg.supabaseUrlError
            ? cfg.supabaseUrlError
            : cfg.supabaseUrl
            ? 'Supabase URL detected, but SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) is missing on the server. Running in preview memory mode until server secrets are configured.'
            : 'Supabase environment variables are not configured. Running in server memory preview mode.',
        });
      }

      try {
        await supabaseRest(cfg, '/website_settings?select=shop_name&limit=1');
        const latencyMs = Date.now() - start;
        return jsonResponse({
          ok: true,
          storageMode: 'supabase',
          connected: true,
          hasTables: true,
          latencyMs,
          ephemeralSessionSecret: cfg.ephemeralSecret,
          message: `Connected to shared Supabase PostgreSQL (${latencyMs}ms). All visitors share live data.`,
        });
      } catch (err: any) {
        const latencyMs = Date.now() - start;
        const missingTable =
          err?.code === '42P01' ||
          err?.code === 'PGRST205' ||
          String(err?.message || '').includes('does not exist');
        const causeCode = err?.cause?.code || err?.cause?.errors?.[0]?.code || '';
        const causeMsg = err?.cause?.message || '';
        const detail = [causeCode, causeMsg].filter(Boolean).join(': ');
        let hostNote = '';
        if (causeCode === 'ENOTFOUND' || String(err?.message || '') === 'fetch failed') {
          try {
            const parsedHost = new URL(cfg.supabaseUrl).hostname;
            hostNote = ` (host "${parsedHost}" could not be reached — verify SUPABASE_URL / VITE_SUPABASE_URL)`;
          } catch {
            hostNote = '';
          }
        }
        return jsonResponse({
          ok: false,
          storageMode: 'supabase',
          connected: missingTable,
          hasTables: false,
          latencyMs,
          causeCode: causeCode || undefined,
          message: missingTable
            ? 'Connected to Supabase project, but database tables do not exist yet. Run migrations 001 and 002 in Supabase SQL Editor.'
            : `Supabase connection error: ${err?.message || 'Unknown error'}${detail ? ` [${detail}]` : ''}${hostNote}`,
        });
      }
    }

    // ------------------------------------------------------------------
    // 2. PUBLIC STOREFRONT DATA
    // ------------------------------------------------------------------
    if (path === '/api/storefront' && method === 'GET') {
      try {
        const data = await loadStoreFromBackend(cfg, false);
        return jsonResponse(data);
      } catch (err: any) {
        // If configured Supabase project cannot be resolved or tables aren't migrated yet,
        // serve the built-in catalog so visitors do not hit a broken storefront while admin diagnostics flag the issue.
        const mem = getMemoryStore();
        return jsonResponse({
          settings: mem.settings,
          categories: [...mem.categories].sort((a, b) => a.displayOrder - b.displayOrder),
          products: mem.products.filter((p) => p.published),
          source: 'memory',
          warning: err?.message || 'Supabase temporarily unreachable; displaying default catalog.',
        });
      }
    }

    // ------------------------------------------------------------------
    // 3. PUBLIC CHECKOUT VALIDATION & VERIFIED ORDER CREATION
    // ------------------------------------------------------------------
    if (path === '/api/checkout/validate' && method === 'POST') {
      const body = await parseJsonBody<{ items?: CartItem[]; deliveryZone?: string }>(request);
      if (!body) return jsonResponse({ error: 'Invalid JSON request body.' }, 400);

      const store = await loadStoreFromBackend(cfg, false);
      const validation = validateCartAgainstCatalog(
        body.items || [],
        store.products,
        store.settings,
        body.deliveryZone
      );
      return jsonResponse(validation);
    }

    if (path === '/api/orders' && method === 'POST') {
      const body = await parseJsonBody<{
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
      }>(request);

      if (!body) return jsonResponse({ success: false, error: 'Invalid JSON body.' }, 400);
      if (!body.customerName?.trim()) {
        return jsonResponse({ success: false, error: 'Full customer name is required.' }, 400);
      }
      if (!body.customerPhone?.trim()) {
        return jsonResponse({ success: false, error: 'Valid phone number is required.' }, 400);
      }
      if (!body.deliveryAddress?.trim() || !body.city?.trim()) {
        return jsonResponse(
          { success: false, error: 'Complete street delivery address is required.' },
          400
        );
      }
      if (!Array.isArray(body.items) || body.items.length === 0) {
        return jsonResponse({ success: false, error: 'Your order has no items.' }, 400);
      }

      const checkoutSource = body.checkoutSource === 'cart' ? 'cart' : 'buy_now';

      if (cfg.supabaseConfigured) {
        const store = await loadStoreFromBackend(cfg, false);
        const validation = validateCartAgainstCatalog(
          body.items,
          store.products,
          store.settings,
          body.deliveryZone
        );

        if (!validation.valid) {
          return jsonResponse(
            {
              success: false,
              error: validation.errors[0] || 'Unable to validate items against live stock.',
            },
            400
          );
        }

        // Check existing order for idempotency first
        if (body.idempotencyKey) {
          const existingRows = await supabaseRest<any[]>(
            cfg,
            `/orders?select=*&idempotency_key=eq.${encodeURIComponent(body.idempotencyKey)}&limit=1`
          );
          if (existingRows.length > 0) {
            return jsonResponse({ success: true, order: mapSupabaseOrderRow(existingRows[0]) });
          }
        }

        const randomSuffix = Math.floor(1000 + Math.random() * 9000);
        const orderNumber = `FFP-${new Date().getFullYear()}-${randomSuffix}`;
        const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const rpcPayloadWithZone = {
          p_order_id: orderId,
          p_order_number: orderNumber,
          p_idempotency_key: body.idempotencyKey || null,
          p_customer_name: body.customerName.trim(),
          p_customer_phone: body.customerPhone.trim(),
          p_customer_email: body.customerEmail?.trim() || null,
          p_delivery_address: body.deliveryAddress.trim(),
          p_city: body.city.trim(),
          p_postal_code: body.postalCode?.trim() || null,
          p_order_notes: body.orderNotes?.trim() || null,
          p_checkout_source: checkoutSource,
          p_items: validation.items.map((it) => ({
            productId: it.productId,
            size: it.size,
            color: it.color,
            quantity: it.quantity,
          })),
          p_delivery_zone: validation.deliveryZone,
        };

        let createdOrderId = orderId;
        try {
          const rpcRes = await supabaseRest<any>(cfg, '/rpc/create_verified_order', {
            method: 'POST',
            body: rpcPayloadWithZone,
          });
          if (rpcRes && typeof rpcRes === 'object' && rpcRes.orderId) {
            createdOrderId = rpcRes.orderId;
          }
        } catch (rpcErr: any) {
          // Graceful backward-compatibility if SQL migration 002 hasn't been applied yet
          const isOldSignature =
            rpcErr?.code === 'PGRST202' ||
            String(rpcErr?.message || '').includes('p_delivery_zone');

          if (!isOldSignature) {
            return jsonResponse(
              { success: false, error: rpcErr?.message || 'Failed to reserve stock for order.' },
              400
            );
          }

          const { p_delivery_zone: _omitted, ...legacyRpcPayload } = rpcPayloadWithZone;
          const legacyRes = await supabaseRest<any>(cfg, '/rpc/create_verified_order', {
            method: 'POST',
            body: legacyRpcPayload,
          });
          if (legacyRes && typeof legacyRes === 'object' && legacyRes.orderId) {
            createdOrderId = legacyRes.orderId;
          }

          // Reconcile server-computed delivery zone shipping fee and total on the created row
          await supabaseRest(cfg, `/orders?id=eq.${encodeURIComponent(createdOrderId)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              shipping_fee: validation.shippingFee,
              total: validation.total,
            },
          });
        }

        const createdRows = await supabaseRest<any[]>(
          cfg,
          `/orders?select=*&id=eq.${encodeURIComponent(createdOrderId)}&limit=1`
        );
        if (createdRows.length === 0) {
          return jsonResponse(
            { success: false, error: 'Order was recorded but could not be retrieved.' },
            500
          );
        }

        const createdOrder = mapSupabaseOrderRow(createdRows[0]);
        if (!createdOrder.deliveryZone) {
          createdOrder.deliveryZone = validation.deliveryZone;
        }
        return jsonResponse({ success: true, order: createdOrder }, 201);
      }

      // Memory mode fallback
      const mem = getMemoryStore();
      if (body.idempotencyKey && mem.idempotencyKeys[body.idempotencyKey]) {
        const existingNum = mem.idempotencyKeys[body.idempotencyKey];
        const existing = mem.orders.find((o) => o.orderNumber === existingNum);
        if (existing) {
          return jsonResponse({ success: true, order: existing });
        }
      }

      const validation = validateCartAgainstCatalog(
        body.items,
        mem.products,
        mem.settings,
        body.deliveryZone
      );
      if (!validation.valid) {
        return jsonResponse(
          { success: false, error: validation.errors[0] || 'Unable to place order.' },
          400
        );
      }

      const now = new Date().toISOString();
      for (const item of validation.items) {
        const prod = mem.products.find((p) => p.id === item.productId);
        if (prod) {
          prod.stock = Math.max(0, prod.stock - item.quantity);
          prod.updatedAt = now;
        }
      }

      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `FFP-${new Date().getFullYear()}-${randomSuffix}`;
      const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const newOrder: Order = {
        id: orderId,
        orderNumber,
        customerName: body.customerName.trim(),
        customerPhone: body.customerPhone.trim(),
        customerEmail: body.customerEmail?.trim() || '',
        deliveryAddress: body.deliveryAddress.trim(),
        city: body.city.trim(),
        postalCode: body.postalCode?.trim() || '',
        orderNotes: body.orderNotes?.trim() || '',
        items: validation.items,
        subtotal: validation.subtotal,
        shippingFee: validation.shippingFee,
        total: validation.total,
        deliveryZone: validation.deliveryZone,
        status: 'Pending',
        isDemo: false,
        checkoutSource,
        history: [
          {
            status: 'Pending',
            timestamp: now,
            note: 'Order placed, verified against live inventory, and registered.',
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      mem.orders.unshift(newOrder);
      if (body.idempotencyKey) {
        mem.idempotencyKeys[body.idempotencyKey] = orderNumber;
      }
      return jsonResponse({ success: true, order: newOrder }, 201);
    }

    // Masked public order lookup (omits PII such as phone, email, street address)
    if (path === '/api/orders/lookup' && method === 'GET') {
      const orderNumber = (url.searchParams.get('orderNumber') || '').trim().toUpperCase();
      if (!orderNumber) {
        return jsonResponse({ error: 'Order reference number is required.' }, 400);
      }

      let found: Order | null = null;
      if (cfg.supabaseConfigured) {
        const rows = await supabaseRest<any[]>(
          cfg,
          `/orders?select=*&order_number=eq.${encodeURIComponent(orderNumber)}&limit=1`
        );
        if (rows[0]) found = mapSupabaseOrderRow(rows[0]);
      } else {
        const mem = getMemoryStore();
        found = mem.orders.find((o) => o.orderNumber.toUpperCase() === orderNumber) || null;
      }

      if (!found) {
        return jsonResponse({ error: 'No order found matching that order reference.' }, 404);
      }

      return jsonResponse({
        order: {
          id: found.id,
          orderNumber: found.orderNumber,
          customerName: maskCustomerName(found.customerName),
          customerPhone: '',
          customerEmail: '',
          deliveryAddress: '',
          city: found.city,
          postalCode: '',
          orderNotes: '',
          items: found.items,
          subtotal: found.subtotal,
          shippingFee: found.shippingFee,
          total: found.total,
          status: found.status,
          deliveryZone: found.deliveryZone,
          isDemo: found.isDemo,
          checkoutSource: found.checkoutSource,
          history: found.history,
          createdAt: found.createdAt,
          updatedAt: found.updatedAt,
        } satisfies Order,
      });
    }

    // ------------------------------------------------------------------
    // 4. ADMIN AUTHENTICATION & FIRST-RUN SETUP
    // ------------------------------------------------------------------
    if (path === '/api/admin/status' && method === 'GET') {
      let existingAdmin: { username: string } | null = null;
      let hasTables = true;
      let connectionError: string | undefined;

      try {
        existingAdmin = await getAdminRecord(cfg);
      } catch (err: any) {
        const missingTable =
          err?.code === '42P01' ||
          err?.code === 'PGRST205' ||
          String(err?.message || '').includes('does not exist');
        if (missingTable) {
          hasTables = false;
        } else {
          connectionError = err?.message || 'Unable to reach Supabase.';
        }
      }

      const needsSetup = !existingAdmin && !cfg.bootstrapPassword;
      return jsonResponse({
        needsSetup,
        hasAdmin: Boolean(existingAdmin),
        hasBootstrapEnv: Boolean(cfg.bootstrapPassword),
        storageMode: cfg.supabaseConfigured ? 'supabase' : 'memory',
        supabaseConfigured: cfg.supabaseConfigured,
        hasTables,
        connectionError,
      });
    }

    if (path === '/api/admin/setup' && method === 'POST') {
      const body = await parseJsonBody<{ username?: string; password?: string }>(request);
      if (!body) return jsonResponse({ success: false, error: 'Invalid request body.' }, 400);

      const username = (body.username || '').trim();
      const password = (body.password || '').trim();

      if (username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
        return jsonResponse(
          {
            success: false,
            error: 'Username must be at least 3 characters using letters, numbers, dots, underscores, or hyphens.',
          },
          400
        );
      }
      if (password.length < 8) {
        return jsonResponse(
          { success: false, error: 'Password must be at least 8 characters long.' },
          400
        );
      }

      const existing = await getAdminRecord(cfg);
      if (existing || cfg.bootstrapPassword) {
        return jsonResponse(
          { success: false, error: 'Administrator account is already initialized. Please sign in.' },
          409
        );
      }

      const passwordHash = await hashPassword(password);
      await saveAdminRecord(cfg, {
        username,
        passwordHash,
        mustChangePassword: false,
      });

      const token = await signAdminToken(
        {
          u: username,
          r: 'admin',
          mcp: false,
          exp: Date.now() + 12 * 3600 * 1000,
        },
        cfg.sessionSecret
      );

      return jsonResponse({
        success: true,
        token,
        user: { username, role: 'admin' as const, mustChangePassword: false },
      });
    }

    if (path === '/api/admin/login' && method === 'POST') {
      const body = await parseJsonBody<{ username?: string; password?: string }>(request);
      if (!body) return jsonResponse({ success: false, error: 'Invalid request body.' }, 400);

      const cleanUser = (body.username || '').trim();
      const cleanPass = (body.password || '').trim();

      if (!cleanUser || !cleanPass) {
        return jsonResponse(
          { success: false, error: 'Please enter both Administrator ID and Password.' },
          400
        );
      }

      let adminRec = await getAdminRecord(cfg);

      // Provision initial admin from server environment variables on first login
      if (!adminRec) {
        if (!cfg.bootstrapPassword) {
          return jsonResponse(
            {
              success: false,
              needsSetup: true,
              error: 'No administrator account is configured yet. Complete initial administrator setup.',
            },
            401
          );
        }

        if (
          cleanUser.toLowerCase() !== cfg.bootstrapUsername.toLowerCase() ||
          cleanPass !== cfg.bootstrapPassword
        ) {
          return jsonResponse(
            {
              success: false,
              error: 'Invalid administrator credentials. Please check your ID and Password.',
            },
            401
          );
        }

        const hash = await hashPassword(cleanPass);
        await saveAdminRecord(cfg, {
          username: cfg.bootstrapUsername,
          passwordHash: hash,
          mustChangePassword: false,
        });
        adminRec = await getAdminRecord(cfg);
      }

      if (!adminRec) {
        return jsonResponse(
          { success: false, error: 'Unable to initialize administrator record.' },
          500
        );
      }

      const userMatch = cleanUser.toLowerCase() === adminRec.username.toLowerCase();
      const passMatch = await verifyPassword(cleanPass, adminRec.passwordHash);

      if (!userMatch || !passMatch) {
        return jsonResponse(
          {
            success: false,
            error: 'Invalid administrator credentials. Please check your ID and Password.',
          },
          401
        );
      }

      const token = await signAdminToken(
        {
          u: adminRec.username,
          r: 'admin',
          mcp: adminRec.mustChangePassword,
          exp: Date.now() + 12 * 3600 * 1000,
        },
        cfg.sessionSecret
      );

      return jsonResponse({
        success: true,
        token,
        user: {
          username: adminRec.username,
          role: 'admin' as const,
          mustChangePassword: adminRec.mustChangePassword,
        },
      });
    }

    if (path === '/api/admin/session' && method === 'GET') {
      const auth = await requireAdmin(request, cfg);
      if (auth instanceof Response) return auth;
      return jsonResponse({ valid: true, user: auth });
    }

    // ------------------------------------------------------------------
    // 5. PROTECTED ADMIN ROUTES (Bearer Token Required)
    // ------------------------------------------------------------------
    if (path.startsWith('/api/admin/')) {
      const auth = await requireAdmin(request, cfg);
      if (auth instanceof Response) return auth;

      if (path === '/api/admin/change-password' && method === 'POST') {
        const body = await parseJsonBody<{
          currentPassword?: string;
          newPassword?: string;
          newUsername?: string;
        }>(request);
        if (!body) return jsonResponse({ success: false, error: 'Invalid request body.' }, 400);

        const currentPassword = (body.currentPassword || '').trim();
        const newPassword = (body.newPassword || '').trim();
        const newUsername = (body.newUsername || '').trim();

        const adminRec = await getAdminRecord(cfg);
        if (!adminRec) {
          return jsonResponse({ success: false, error: 'Administrator account not found.' }, 404);
        }

        const matches = await verifyPassword(currentPassword, adminRec.passwordHash);
        if (!matches) {
          return jsonResponse({ success: false, error: 'Current password does not match.' }, 400);
        }

        if (newPassword.length < 8) {
          return jsonResponse(
            { success: false, error: 'New password must be at least 8 characters long.' },
            400
          );
        }
        if (newUsername && (newUsername.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(newUsername))) {
          return jsonResponse(
            { success: false, error: 'Invalid username format.' },
            400
          );
        }

        const nextUsername = newUsername || adminRec.username;
        const nextHash = await hashPassword(newPassword);
        await saveAdminRecord(cfg, {
          id: adminRec.id,
          username: nextUsername,
          passwordHash: nextHash,
          mustChangePassword: false,
        });

        const nextToken = await signAdminToken(
          {
            u: nextUsername,
            r: 'admin',
            mcp: false,
            exp: Date.now() + 12 * 3600 * 1000,
          },
          cfg.sessionSecret
        );

        return jsonResponse({
          success: true,
          token: nextToken,
          user: { username: nextUsername, role: 'admin' as const, mustChangePassword: false },
        });
      }

      if (path === '/api/admin/dashboard' && method === 'GET') {
        const store = await loadStoreFromBackend(cfg, true);
        let orders: Order[] = [];

        if (cfg.supabaseConfigured) {
          const orderRows = await supabaseRest<any[]>(
            cfg,
            '/orders?select=*&order=created_at.desc'
          );
          orders = orderRows.map(mapSupabaseOrderRow);
        } else {
          orders = getMemoryStore().orders;
        }

        return jsonResponse({
          settings: store.settings,
          categories: store.categories,
          products: store.products,
          orders,
          statistics: computeStatistics(store.products, orders),
          storageMode: store.source,
        });
      }

      if (path === '/api/admin/settings' && method === 'PUT') {
        const body = await parseJsonBody<Partial<WebsiteSettings>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);

        const current = await loadStoreFromBackend(cfg, true);
        const merged: WebsiteSettings = {
          ...current.settings,
          ...body,
          updatedAt: new Date().toISOString(),
        };

        if (merged.heroImages && merged.heroImages.length > 0) {
          merged.heroImages = merged.heroImages
            .map((u) => sanitizeImageUrl(u))
            .filter(Boolean);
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

        if (cfg.supabaseConfigured) {
          const payload = buildSettingsDbPayload(merged);
          try {
            const rows = await supabaseRest<any[]>(cfg, '/website_settings?on_conflict=id', {
              method: 'POST',
              prefer: 'resolution=merge-duplicates,return=representation',
              body: payload,
            });
            return jsonResponse({
              settings: rows[0] ? mapSupabaseSettingsRow(rows[0]) : merged,
            });
          } catch (err: any) {
            // Backward compatibility if column enable_delivery_fee hasn't been added via migration 002
            const isMissingDeliveryCols =
              err?.code === 'PGRST204' ||
              String(err?.message || '').includes('enable_delivery_fee') ||
              String(err?.message || '').includes('delivery_fee_in_dhaka');
            if (!isMissingDeliveryCols) throw err;

            const {
              enable_delivery_fee: _1,
              delivery_fee_in_dhaka: _2,
              delivery_fee_out_of_dhaka: _3,
              delivery_in_dhaka_label: _4,
              delivery_out_of_dhaka_label: _5,
              ...legacyPayload
            } = payload;
            await supabaseRest(cfg, '/website_settings?on_conflict=id', {
              method: 'POST',
              prefer: 'resolution=merge-duplicates,return=minimal',
              body: legacyPayload,
            });
            return jsonResponse({
              settings: merged,
              warning:
                'Saved core settings, but migration 002 is needed in Supabase to persist custom delivery zone columns.',
            });
          }
        }

        getMemoryStore().settings = merged;
        return jsonResponse({ settings: merged });
      }

      if (path === '/api/admin/products' && method === 'POST') {
        const body = await parseJsonBody<Partial<Product>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        if (!body.name?.trim()) {
          return jsonResponse({ error: 'Product name is required.' }, 400);
        }

        const now = new Date().toISOString();
        const existingProducts = (await loadStoreFromBackend(cfg, true)).products;
        const existing = body.id ? existingProducts.find((p) => p.id === body.id) : undefined;

        const cleanImages = (Array.isArray(body.images) ? body.images : existing?.images || [])
          .map((u) => sanitizeImageUrl(u))
          .filter(Boolean);

        const productToSave: Product = {
          id: existing?.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: body.name.trim(),
          sku: (body.sku || existing?.sku || `FFP-${Date.now().toString().slice(-4)}`).trim(),
          description: body.description ?? existing?.description ?? '',
          price: Math.max(0, Number(body.price ?? existing?.price ?? 100)),
          originalPrice:
            body.originalPrice !== undefined
              ? body.originalPrice != null && Number(body.originalPrice) >= 0
                ? Number(body.originalPrice)
                : null
              : existing?.originalPrice ?? null,
          images: cleanImages.length > 0 ? cleanImages : [HERO_IMAGE],
          categoryIds: Array.isArray(body.categoryIds)
            ? body.categoryIds
            : existing?.categoryIds || ['cat-mens'],
          sizes:
            Array.isArray(body.sizes) && body.sizes.length > 0
              ? body.sizes
              : existing?.sizes || ['S', 'M', 'L'],
          colors:
            Array.isArray(body.colors) && body.colors.length > 0
              ? body.colors
              : existing?.colors || [{ name: 'Default', hex: '#222222' }],
          stock: Math.max(0, Math.floor(Number(body.stock ?? existing?.stock ?? 10))),
          featured: body.featured ?? existing?.featured ?? false,
          newArrival: body.newArrival ?? existing?.newArrival ?? true,
          onSale: body.onSale ?? existing?.onSale ?? false,
          published: body.published ?? existing?.published ?? true,
          isDemo: existing?.isDemo ?? false,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };

        if (cfg.supabaseConfigured) {
          if (existing) {
            const rows = await supabaseRest<any[]>(
              cfg,
              `/products?id=eq.${encodeURIComponent(existing.id)}`,
              {
                method: 'PATCH',
                prefer: 'return=representation',
                body: buildProductDbPayload(productToSave, true),
              }
            );
            return jsonResponse({
              product: rows[0] ? mapSupabaseProductRow(rows[0]) : productToSave,
            });
          }

          const isNumericPk = await detectNumericPkSchema(cfg);
          const rows = await supabaseRest<any[]>(cfg, '/products', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildProductDbPayload(productToSave, isNumericPk),
          });
          return jsonResponse({
            product: rows[0] ? mapSupabaseProductRow(rows[0]) : productToSave,
          });
        }

        const mem = getMemoryStore();
        const idx = mem.products.findIndex((p) => p.id === productToSave.id);
        if (idx > -1) {
          mem.products[idx] = productToSave;
        } else {
          mem.products.unshift(productToSave);
        }
        return jsonResponse({ product: productToSave });
      }

      if (path.startsWith('/api/admin/products/') && method === 'DELETE') {
        const productId = decodeURIComponent(path.slice('/api/admin/products/'.length));
        if (!productId) return jsonResponse({ error: 'Product ID is required.' }, 400);

        if (cfg.supabaseConfigured) {
          await supabaseRest(cfg, `/products?id=eq.${encodeURIComponent(productId)}`, {
            method: 'DELETE',
            prefer: 'return=minimal',
          });
          return jsonResponse({ success: true });
        }

        const mem = getMemoryStore();
        mem.products = mem.products.filter((p) => p.id !== productId);
        return jsonResponse({ success: true });
      }

      if (path === '/api/admin/categories' && method === 'POST') {
        const body = await parseJsonBody<Partial<Category>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        if (!body.name?.trim()) {
          return jsonResponse({ error: 'Category name is required.' }, 400);
        }

        const store = await loadStoreFromBackend(cfg, true);
        const existing = body.id ? store.categories.find((c) => c.id === body.id) : undefined;
        const name = body.name.trim();
        const slug =
          (body.slug || '').trim() ||
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') ||
          `cat-${Date.now()}`;

        const categoryToSave: Category = {
          id: existing?.id || `cat-${slug}-${Date.now().toString(36).slice(-4)}`,
          name,
          slug,
          description: body.description ?? existing?.description ?? '',
          image:
            sanitizeImageUrl(body.image ?? existing?.image, IMG_MENS_COAT) || IMG_MENS_COAT,
          displayOrder:
            body.displayOrder ?? existing?.displayOrder ?? store.categories.length + 1,
          featured: body.featured ?? existing?.featured ?? true,
        };

        if (cfg.supabaseConfigured) {
          if (existing) {
            const rows = await supabaseRest<any[]>(
              cfg,
              `/categories?id=eq.${encodeURIComponent(existing.id)}`,
              {
                method: 'PATCH',
                prefer: 'return=representation',
                body: buildCategoryDbPayload(categoryToSave, true),
              }
            );
            return jsonResponse({
              category: rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave,
            });
          }

          const isNumericPk = await detectNumericPkSchema(cfg);
          const rows = await supabaseRest<any[]>(cfg, '/categories', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildCategoryDbPayload(categoryToSave, isNumericPk),
          });
          return jsonResponse({
            category: rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave,
          });
        }

        const mem = getMemoryStore();
        const idx = mem.categories.findIndex((c) => c.id === categoryToSave.id);
        if (idx > -1) {
          mem.categories[idx] = categoryToSave;
        } else {
          mem.categories.push(categoryToSave);
        }
        return jsonResponse({ category: categoryToSave });
      }

      if (path === '/api/admin/categories/reorder' && method === 'POST') {
        const body = await parseJsonBody<{ categoryIds?: string[] }>(request);
        if (!body || !Array.isArray(body.categoryIds)) {
          return jsonResponse({ error: 'categoryIds array is required.' }, 400);
        }

        if (cfg.supabaseConfigured) {
          const now = new Date().toISOString();
          await Promise.all(
            body.categoryIds.map((id, idx) =>
              supabaseRest(cfg, `/categories?id=eq.${encodeURIComponent(id)}`, {
                method: 'PATCH',
                prefer: 'return=minimal',
                body: { display_order: idx + 1, updated_at: now },
              })
            )
          );
          return jsonResponse({ success: true });
        }

        const mem = getMemoryStore();
        body.categoryIds.forEach((id, idx) => {
          const cat = mem.categories.find((c) => c.id === id);
          if (cat) cat.displayOrder = idx + 1;
        });
        return jsonResponse({ success: true });
      }

      if (path.startsWith('/api/admin/categories/') && method === 'DELETE') {
        const categoryId = decodeURIComponent(path.slice('/api/admin/categories/'.length));
        const body = (await parseJsonBody<{ reassignToId?: string }>(request)) || {};
        const reassignToId = body.reassignToId;

        if (cfg.supabaseConfigured) {
          const store = await loadStoreFromBackend(cfg, true);
          const affected = store.products.filter((p) => p.categoryIds.includes(categoryId));
          const now = new Date().toISOString();

          await Promise.all(
            affected.map((p) => {
              let nextIds = p.categoryIds.filter((cid) => cid !== categoryId);
              if (reassignToId && reassignToId !== 'none' && !nextIds.includes(reassignToId)) {
                nextIds = [...nextIds, reassignToId];
              }
              return supabaseRest(cfg, `/products?id=eq.${encodeURIComponent(p.id)}`, {
                method: 'PATCH',
                prefer: 'return=minimal',
                body: { category_ids: nextIds, updated_at: now },
              });
            })
          );

          await supabaseRest(cfg, `/categories?id=eq.${encodeURIComponent(categoryId)}`, {
            method: 'DELETE',
            prefer: 'return=minimal',
          });
          return jsonResponse({ success: true });
        }

        const mem = getMemoryStore();
        mem.categories = mem.categories.filter((c) => c.id !== categoryId);
        mem.products.forEach((p) => {
          if (p.categoryIds.includes(categoryId)) {
            p.categoryIds = p.categoryIds.filter((cid) => cid !== categoryId);
            if (
              reassignToId &&
              reassignToId !== 'none' &&
              !p.categoryIds.includes(reassignToId)
            ) {
              p.categoryIds.push(reassignToId);
            }
          }
        });
        return jsonResponse({ success: true });
      }

      if (
        path.startsWith('/api/admin/orders/') &&
        path.endsWith('/status') &&
        method === 'PATCH'
      ) {
        const orderId = decodeURIComponent(
          path.slice('/api/admin/orders/'.length, -'/status'.length)
        );
        const body = await parseJsonBody<{ status?: OrderStatus; note?: string }>(request);
        if (!body || !body.status || !VALID_ORDER_STATUSES.includes(body.status)) {
          return jsonResponse({ success: false, error: 'Invalid order status.' }, 400);
        }

        const now = new Date().toISOString();
        const note =
          (body.note || '').trim() || `Status updated to ${body.status} by administrator.`;

        if (cfg.supabaseConfigured) {
          const rows = await supabaseRest<any[]>(
            cfg,
            `/orders?select=*&id=eq.${encodeURIComponent(orderId)}&limit=1`
          );
          if (!rows[0]) {
            return jsonResponse({ success: false, error: 'Order not found.' }, 404);
          }

          const order = mapSupabaseOrderRow(rows[0]);
          const wasCancelled = order.status === 'Cancelled';
          order.status = body.status;
          order.updatedAt = now;
          order.history = [
            { status: body.status, timestamp: now, note },
            ...(order.history || []),
          ];

          await supabaseRest(cfg, `/orders?id=eq.${encodeURIComponent(orderId)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: {
              status: order.status,
              history: order.history,
              updated_at: now,
            },
          });

          // Restore inventory once when transitioning into Cancelled
          if (body.status === 'Cancelled' && !wasCancelled) {
            for (const item of order.items) {
              const prodRows = await supabaseRest<any[]>(
                cfg,
                `/products?select=id,stock&id=eq.${encodeURIComponent(item.productId)}&limit=1`
              );
              if (prodRows[0]) {
                await supabaseRest(
                  cfg,
                  `/products?id=eq.${encodeURIComponent(item.productId)}`,
                  {
                    method: 'PATCH',
                    prefer: 'return=minimal',
                    body: {
                      stock: Number(prodRows[0].stock) + item.quantity,
                      updated_at: now,
                    },
                  }
                );
              }
            }
          }

          return jsonResponse({ success: true, order });
        }

        const mem = getMemoryStore();
        const order = mem.orders.find((o) => o.id === orderId);
        if (!order) {
          return jsonResponse({ success: false, error: 'Order not found.' }, 404);
        }
        const wasCancelled = order.status === 'Cancelled';
        order.status = body.status;
        order.updatedAt = now;
        order.history.unshift({ status: body.status, timestamp: now, note });

        if (body.status === 'Cancelled' && !wasCancelled) {
          for (const item of order.items) {
            const prod = mem.products.find((p) => p.id === item.productId);
            if (prod) {
              prod.stock += item.quantity;
              prod.updatedAt = now;
            }
          }
        }
        return jsonResponse({ success: true, order });
      }

      if (path === '/api/admin/orders/demo' && method === 'DELETE') {
        if (cfg.supabaseConfigured) {
          const rows = await supabaseRest<any[]>(cfg, '/orders?is_demo=eq.true', {
            method: 'DELETE',
            prefer: 'return=representation',
          });
          return jsonResponse({ success: true, clearedCount: rows.length });
        }

        const mem = getMemoryStore();
        const before = mem.orders.length;
        mem.orders = mem.orders.filter((o) => !o.isDemo);
        return jsonResponse({ success: true, clearedCount: before - mem.orders.length });
      }

      if (path === '/api/admin/seed-defaults' && method === 'POST') {
        if (cfg.supabaseConfigured) {
          await seedDefaultCatalogToSupabase(cfg);
          return jsonResponse({ success: true, storageMode: 'supabase' });
        }
        return jsonResponse({ success: true, storageMode: 'memory' });
      }

      if (path === '/api/admin/upload' && method === 'POST') {
        const formData = await request.formData();
        const fileEntry = formData.get('file');
        const folderRaw = String(formData.get('folder') || 'uploads');
        const folder = folderRaw.replace(/[^a-zA-Z0-9_-]/g, '') || 'uploads';

        if (!fileEntry || typeof fileEntry === 'string') {
          return jsonResponse({ error: 'Image file is required.' }, 400);
        }

        const file = fileEntry as File;
        const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
        if (!allowedMime.includes(file.type)) {
          return jsonResponse({ error: 'Allowed formats: JPEG, PNG, WEBP, AVIF.' }, 400);
        }
        if (file.size > 5 * 1024 * 1024) {
          return jsonResponse({ error: 'Image size limit is 5MB.' }, 400);
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!validateImageMagicBytes(bytes, file.type)) {
          return jsonResponse(
            { error: 'File contents do not match the declared image format.' },
            400
          );
        }

        const extMap: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/avif': 'avif',
        };
        const ext = extMap[file.type] || 'jpg';

        if (cfg.supabaseConfigured) {
          const objectPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
          let uploadRes: Response;
          try {
            uploadRes = await fetch(
              `${cfg.supabaseUrl}/storage/v1/object/fashion-assets/${objectPath}`,
              {
                method: 'POST',
                headers: {
                  ...buildSupabaseAuthHeaders(cfg.supabaseServiceKey),
                  'Content-Type': file.type,
                  'x-upsert': 'true',
                  'cache-control': '31536000',
                },
                body: bytes,
              }
            );
          } catch (netErr: any) {
            return jsonResponse(
              {
                error: `Unable to reach Supabase Storage (${netErr?.cause?.code || netErr?.message || 'network error'}).`,
              },
              502
            );
          }

          if (!uploadRes.ok) {
            const errTxt = await uploadRes.text();
            return jsonResponse(
              { error: `Supabase Storage upload failed: ${errTxt || uploadRes.statusText}` },
              502
            );
          }

          const publicUrl = `${cfg.supabaseUrl}/storage/v1/object/public/fashion-assets/${objectPath}`;
          return jsonResponse({ url: publicUrl, storage: 'supabase-storage' });
        }

        // Preview memory mode fallback: safe data URL derived from magic-byte-verified upload
        const dataUrl = `data:${file.type};base64,${toBase64(bytes)}`;
        return jsonResponse({ url: dataUrl, storage: 'memory-preview' });
      }
    }

    return jsonResponse({ error: 'API route not found.' }, 404);
  } catch (err: any) {
    if (!(err instanceof SupabaseHttpError)) {
      console.error('API handler error:', err);
    }
    return jsonResponse(
      { error: err?.message || 'Internal server error.' },
      err?.status && err.status >= 400 && err.status < 600 ? err.status : 500
    );
  }
}
