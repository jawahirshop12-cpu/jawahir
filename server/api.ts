import type {
  CartItem,
  Category,
  Order,
  OrderStatus,
  Product,
  WebsiteSettings,
} from '../src/types';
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
  maskCustomerName,
  sanitizeImageUrl,
  sanitizeLinkUrl,
  validateCartAgainstCatalog,
} from './defaults';

export type EnvRecord = Record<string, string | undefined>;

interface ResolvedConfig {
  supabaseUrl: string;
  supabaseUrlError: string;
  supabaseUrlRepaired: boolean;
  serviceKeyMismatch: boolean;
  supabaseAnonKey: string;
  supabaseServiceKey: string;
  supabasePublicReady: boolean;
  supabaseServerReady: boolean;
  bootstrapUsername: string;
  bootstrapPassword: string;
  sessionSecret: string;
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const ADMIN_SESSION_COOKIE_NAME = 'ffp_admin_session';
const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const NO_CACHE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
};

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

function pickFirstRealEnv(values: (string | undefined)[]): string {
  for (const val of values) {
    const cleaned = cleanEnvValue(val);
    if (cleaned && !isPlaceholder(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

function normalizeAndRepairSupabaseUrl(raw: string): { url: string; repaired: boolean } {
  const cleaned = raw.replace(/\/+$/, '').replace(/\.+$/, '').trim();
  if (!cleaned) return { url: '', repaired: false };
  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname.toLowerCase().endsWith('.supabase')) {
      parsed.hostname = `${parsed.hostname}.co`;
      return {
        url: parsed.toString().replace(/\/+$/, ''),
        repaired: true,
      };
    }
  } catch {
    // leave invalid URL as-is to report clear validation error
  }
  return { url: cleaned, repaired: false };
}

function isValidPublicHostname(hostname: string): boolean {
  if (!hostname || hostname.startsWith('.') || hostname.endsWith('.')) return false;
  if (hostname.toLowerCase().endsWith('.supabase')) return false;
  const labels = hostname.split('.');
  return labels.length >= 2 && labels.every((lbl) => lbl.length > 0);
}

const invalidServiceKeyCache = new Set<string>();
const verifiedServiceKeyCache = new Set<string>();

function extractProjectRefFromUrl(supabaseUrl: string): string {
  try {
    const host = new URL(supabaseUrl).hostname.toLowerCase();
    const parts = host.split('.');
    if (parts.length >= 3 && parts[1] === 'supabase' && parts[2] === 'co') {
      return parts[0];
    }
  } catch {
    // ignore
  }
  return '';
}

function extractProjectRefFromJwt(token: string): string {
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  try {
    const payloadB64 = parts[1];
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((payloadB64.length + 3) % 4);
    const decoded = JSON.parse(atob(padded)) as { ref?: unknown };
    return typeof decoded?.ref === 'string' ? decoded.ref.toLowerCase() : '';
  } catch {
    return '';
  }
}

function buildSupabaseHeaders(apiKey: string, bearerToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: apiKey,
  };
  if (bearerToken) {
    headers['Authorization'] = `Bearer ${bearerToken}`;
  } else if (!apiKey.startsWith('sb_secret_') && !apiKey.startsWith('sb_publishable_')) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

function resolveConfig(env: EnvRecord): ResolvedConfig {
  const rawUrlInput = pickFirstRealEnv([env.SUPABASE_URL, env.VITE_SUPABASE_URL]);
  const { url: rawUrl, repaired: supabaseUrlRepaired } = normalizeAndRepairSupabaseUrl(rawUrlInput);

  let validUrl = false;
  let urlError = '';
  if (rawUrl && !isPlaceholder(rawUrl)) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        urlError = 'Supabase URL must start with https://';
      } else if (!isValidPublicHostname(parsed.hostname)) {
        urlError = `Invalid Supabase hostname "${parsed.hostname}" (expected https://<project-ref>.supabase.co).`;
      } else {
        validUrl = true;
      }
    } catch {
      urlError = 'Configured SUPABASE_URL / VITE_SUPABASE_URL is not a valid URL.';
    }
  }

  const targetRef = validUrl ? extractProjectRefFromUrl(rawUrl) : '';

  const rawAnonCandidates = [
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
    env.VITE_SUPABASE_ANON_KEY,
    env.SUPABASE_PUBLISHABLE_KEY,
    env.SUPABASE_ANON_KEY,
  ];
  let rawAnon = '';
  for (const cand of rawAnonCandidates) {
    const cleaned = cleanEnvValue(cand);
    if (!cleaned || isPlaceholder(cleaned) || cleaned.startsWith('sb_secret_') || cleaned.length < 20) {
      continue;
    }
    const jwtRef = extractProjectRefFromJwt(cleaned);
    if (targetRef && jwtRef && jwtRef !== targetRef) {
      continue;
    }
    rawAnon = cleaned;
    break;
  }

  let rawService = pickFirstRealEnv([env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SECRET_KEY]);
  let serviceKeyMismatch = false;
  if (rawService) {
    const svcJwtRef = extractProjectRefFromJwt(rawService);
    if (targetRef && svcJwtRef && svcJwtRef !== targetRef) {
      rawService = '';
      serviceKeyMismatch = true;
    } else if (validUrl && invalidServiceKeyCache.has(`${rawUrl}::${rawService}`)) {
      rawService = '';
      serviceKeyMismatch = true;
    }
  }

  const validAnon = Boolean(rawAnon);
  const validService = Boolean(rawService && rawService.length >= 20);

  const rawBootUser = cleanEnvValue(env.ADMIN_BOOTSTRAP_USERNAME);
  const rawBootPass = cleanEnvValue(env.ADMIN_BOOTSTRAP_PASSWORD);
  const rawSessionSecret = cleanEnvValue(env.ADMIN_SESSION_SECRET);

  const bootstrapUsername = rawBootUser && !isPlaceholder(rawBootUser) ? rawBootUser : '';
  const bootstrapPassword = rawBootPass && !isPlaceholder(rawBootPass) ? rawBootPass : '';
  const sessionSecret =
    rawSessionSecret && !isPlaceholder(rawSessionSecret) && rawSessionSecret.length >= 16
      ? rawSessionSecret
      : validService
      ? `ffp-svc-hmac:${rawService}`
      : '';

  return {
    supabaseUrl: validUrl ? rawUrl : '',
    supabaseUrlError: urlError,
    supabaseUrlRepaired: validUrl && supabaseUrlRepaired,
    serviceKeyMismatch,
    supabaseAnonKey: validAnon ? rawAnon : '',
    supabaseServiceKey: validService ? rawService : '',
    supabasePublicReady: validUrl && validAnon,
    supabaseServerReady: validUrl && (validService || validAnon),
    bootstrapUsername,
    bootstrapPassword,
    sessionSecret,
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers(NO_CACHE_HEADERS);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), {
    status,
    headers,
  });
}

// ----------------------------------------------------------------------------
// CRYPTOGRAPHY, PASSWORD HASHING & COOKIE SESSION HELPERS (WEBCRYPTO)
// ----------------------------------------------------------------------------
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

function randomTokenHex(byteLen = 32): string {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function derivePbkdf2Hex(
  password: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

async function hashPasswordPbkdf2(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const saltHex = bytesToHex(salt);
  const iterations = 100000;
  const hashHex = await derivePbkdf2Hex(password, salt, iterations);
  return `pbkdf2_sha256$${iterations}$${saltHex}$${hashHex}`;
}

async function verifyPasswordPbkdf2(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;

  let iterations = 100000;
  let saltStr = '';
  let expectedHex = '';

  const trimmed = storedHash.trim();
  if (
    trimmed.startsWith('pbkdf2_sha256$') ||
    trimmed.startsWith('$pbkdf2-sha256$') ||
    trimmed.startsWith('pbkdf2$')
  ) {
    const parts = trimmed.replace(/^\$+/, '').split('$');
    if (parts.length === 4) {
      const parsedIter = parseInt(parts[1], 10);
      if (!Number.isFinite(parsedIter) || parsedIter < 1 || parsedIter > 500000) return false;
      iterations = parsedIter;
      saltStr = parts[2];
      expectedHex = parts[3].toLowerCase();
    } else if (parts.length === 3) {
      saltStr = parts[1];
      expectedHex = parts[2].toLowerCase();
    }
  } else if (trimmed.includes(':') && !trimmed.startsWith('$2')) {
    const parts = trimmed.split(':');
    if (parts.length === 2) {
      saltStr = parts[0];
      expectedHex = parts[1].toLowerCase();
    }
  }

  if (!saltStr || !expectedHex) return false;

  const saltAsHex = hexToBytes(saltStr);
  if (saltAsHex) {
    const computed = await derivePbkdf2Hex(password, saltAsHex, iterations);
    if (constantTimeEqual(computed.toLowerCase(), expectedHex)) {
      return true;
    }
  }

  // Fallback if an earlier implementation hashed with UTF-8 string salt bytes
  const computedUtf8 = await derivePbkdf2Hex(
    password,
    new TextEncoder().encode(saltStr),
    iterations
  );
  return constantTimeEqual(computedUtf8.toLowerCase(), expectedHex);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

interface HmacAdminTokenPayload {
  sub: string;
  ver: string;
  exp: number;
}

async function signHmacSessionToken(
  payload: HmacAdminTokenPayload,
  secret: string
): Promise<string> {
  const dataBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(dataBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `v2.${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyHmacSessionToken(
  token: string,
  secret: string
): Promise<HmacAdminTokenPayload | null> {
  if (!secret || !token.startsWith('v2.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;

  const sigBytes = fromBase64Url(sigB64);
  if (!sigBytes) return null;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sigCopy = new Uint8Array(sigBytes.byteLength);
  sigCopy.set(sigBytes);
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigCopy.buffer,
    new TextEncoder().encode(payloadB64)
  );
  if (!ok) return null;

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as HmacAdminTokenPayload;
    if (!parsed?.sub || !parsed?.exp || Date.now() >= parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(request: Request): Record<string, string> {
  const raw = request.headers.get('Cookie') || '';
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isSecureRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (url.protocol === 'https:') return true;
  const proto = (request.headers.get('x-forwarded-proto') || '').toLowerCase();
  return proto.split(',')[0].trim() === 'https';
}

function buildAdminSessionCookie(
  token: string,
  request: Request,
  maxAgeSeconds = ADMIN_SESSION_TTL_SECONDS
): string {
  const encoded = encodeURIComponent(token);
  if (isSecureRequest(request)) {
    return `${ADMIN_SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
  }
  return `${ADMIN_SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function clearAdminSessionCookie(request: Request): string {
  if (isSecureRequest(request)) {
    return `${ADMIN_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  return `${ADMIN_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function extractAdminSessionToken(request: Request): string {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(request);
  if (cookies[ADMIN_SESSION_COOKIE_NAME]) {
    return cookies[ADMIN_SESSION_COOKIE_NAME].trim();
  }
  return '';
}

function extractAdminSessionTokens(request: Request): string[] {
  const out: string[] = [];
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) out.push(bearer);
  }
  const cookies = parseCookies(request);
  const cookieTok = cookies[ADMIN_SESSION_COOKIE_NAME]?.trim();
  if (cookieTok && !out.includes(cookieTok)) {
    out.push(cookieTok);
  }
  return out;
}

function verifyAdminMutationOrigin(request: Request): boolean {
  const xrw = (request.headers.get('X-Requested-With') || '').trim().toLowerCase();
  if (xrw === 'xmlhttprequest') return true;

  const origin = request.headers.get('Origin');
  const host = request.headers.get('X-Forwarded-Host') || request.headers.get('Host') || '';
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host.toLowerCase() === host.split(',')[0].trim().toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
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
    userJwt?: string;
    adminSessionToken?: string;
    useServiceRole?: boolean;
    allowAnonFallback?: boolean;
  } = {}
): Promise<T> {
  if (!cfg.supabaseUrl) {
    throw new SupabaseHttpError(
      cfg.supabaseUrlError || 'Supabase URL is not configured.',
      503,
      'SUPABASE_UNCONFIGURED'
    );
  }

  const useService = Boolean(init.useServiceRole && cfg.supabaseServiceKey);
  const apiKey = useService
    ? cfg.supabaseServiceKey
    : cfg.supabaseAnonKey || cfg.supabaseServiceKey;

  if (!apiKey) {
    throw new SupabaseHttpError(
      'Supabase API key is not configured on the server.',
      503,
      'SUPABASE_UNCONFIGURED'
    );
  }

  const headers: Record<string, string> = {
    ...buildSupabaseHeaders(apiKey, init.userJwt),
    'Content-Type': 'application/json',
  };
  if (!useService && init.adminSessionToken) {
    headers['x-admin-session'] = init.adminSessionToken;
  }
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
        ? `Supabase host "${host}" could not be resolved (DNS ENOTFOUND). Verify your Project URL in Supabase Dashboard -> Project Settings -> API.`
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

    if (
      useService &&
      res.status === 401 &&
      cfg.supabaseAnonKey &&
      String(msg).toLowerCase().includes('invalid api key')
    ) {
      invalidServiceKeyCache.add(`${cfg.supabaseUrl}::${cfg.supabaseServiceKey}`);
      cfg.supabaseServiceKey = '';
      cfg.serviceKeyMismatch = true;
      if (init.allowAnonFallback !== false) {
        return supabaseRest<T>(cfg, path, {
          ...init,
          useServiceRole: false,
        });
      }
      throw new SupabaseHttpError(String(msg), 401, 'SERVICE_KEY_MISMATCH');
    }

    throw new SupabaseHttpError(String(msg), res.status, code);
  }

  return data as T;
}

async function ensureServiceRoleStatus(cfg: ResolvedConfig): Promise<boolean> {
  if (!cfg.supabaseUrl || !cfg.supabaseServiceKey) {
    return false;
  }
  const cacheKey = `${cfg.supabaseUrl}::${cfg.supabaseServiceKey}`;
  if (verifiedServiceKeyCache.has(cacheKey)) {
    return true;
  }
  if (invalidServiceKeyCache.has(cacheKey)) {
    cfg.supabaseServiceKey = '';
    cfg.serviceKeyMismatch = true;
    return false;
  }

  try {
    await supabaseRest(cfg, '/admin_users?select=id&limit=1', {
      useServiceRole: true,
      allowAnonFallback: false,
    });
    verifiedServiceKeyCache.add(cacheKey);
    return true;
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (
      err?.code === 'SERVICE_KEY_MISMATCH' ||
      err?.status === 401 ||
      err?.status === 403
    ) {
      invalidServiceKeyCache.add(cacheKey);
      cfg.supabaseServiceKey = '';
      cfg.serviceKeyMismatch = true;
      return false;
    }
    if (
      err?.code === '42P01' ||
      err?.code === 'PGRST205' ||
      msg.includes('does not exist')
    ) {
      verifiedServiceKeyCache.add(cacheKey);
      return true;
    }
    throw err;
  }
}

const numericSchemaCache = new Map<string, boolean>();

async function detectNumericPkSchema(
  cfg: ResolvedConfig,
  adminSessionToken?: string
): Promise<boolean> {
  if (!cfg.supabaseUrl) return false;
  const cached = numericSchemaCache.get(cfg.supabaseUrl);
  if (cached !== undefined) return cached;
  try {
    await supabaseRest(cfg, '/products?select=id&id=eq.not_a_numeric_id&limit=1', {
      adminSessionToken,
      useServiceRole: Boolean(cfg.supabaseServiceKey),
    });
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

interface VerifiedAdminContext {
  id: string;
  username: string;
  role: 'admin' | 'super_admin';
  mustChangePassword: boolean;
  sessionToken: string;
}

interface AdminUserRow {
  id: string;
  auth_user_id?: string | null;
  username: string;
  email?: string | null;
  password_hash?: string | null;
  role: string;
  must_change_password?: boolean;
}

async function computeCredentialVersion(row: AdminUserRow): Promise<string> {
  const hash = await sha256Hex(`${row.username}::${row.password_hash || ''}::${row.role}`);
  return hash.slice(0, 16);
}

async function verifyAdminPassword(
  cfg: ResolvedConfig,
  password: string,
  row: AdminUserRow
): Promise<boolean> {
  if (!password) return false;

  const storedHash = (row.password_hash || '').trim();
  if (storedHash) {
    if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
      try {
        const verified = await supabaseRest<boolean>(cfg, '/rpc/verify_admin_password_hash', {
          method: 'POST',
          body: { p_password: password, p_stored_hash: storedHash },
          useServiceRole: true,
        });
        return Boolean(verified);
      } catch {
        return false;
      }
    }
    return verifyPasswordPbkdf2(password, storedHash);
  }

  // Seamless fallback if an existing admin row only had email + Supabase Auth linked
  if (row.email && (cfg.supabaseAnonKey || cfg.supabaseServiceKey)) {
    const apiKey = cfg.supabaseAnonKey || cfg.supabaseServiceKey;
    try {
      const authRes = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: row.email, password }),
      });
      return authRes.ok;
    } catch {
      return false;
    }
  }

  return false;
}

async function createServiceAdminSession(
  cfg: ResolvedConfig,
  row: AdminUserRow
): Promise<string> {
  const token = randomTokenHex(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000).toISOString();

  try {
    await supabaseRest(cfg, '/admin_sessions', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        admin_user_id: row.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
      useServiceRole: true,
      allowAnonFallback: false,
    });
    return token;
  } catch (err: any) {
    // Fallback to deterministic HMAC-SHA256 signed token if migration 005 admin_sessions table hasn't been created yet
    const missingTable =
      err?.code === '42P01' ||
      err?.code === 'PGRST205' ||
      String(err?.message || '').includes('does not exist');
    if (missingTable && cfg.sessionSecret) {
      const ver = await computeCredentialVersion(row);
      return signHmacSessionToken(
        {
          sub: String(row.id),
          ver,
          exp: Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000,
        },
        cfg.sessionSecret
      );
    }
    throw err;
  }
}

async function checkHasAdminInDatabase(cfg: ResolvedConfig): Promise<boolean> {
  const hasValidService = await ensureServiceRoleStatus(cfg);
  if (hasValidService) {
    const rows = await supabaseRest<AdminUserRow[]>(
      cfg,
      '/admin_users?select=id&role=in.(admin,super_admin)&limit=1',
      { useServiceRole: true, allowAnonFallback: false }
    );
    return rows.length > 0;
  }

  const authStatus = await supabaseRest<{ hasAdmin?: boolean }>(
    cfg,
    '/rpc/get_admin_auth_status',
    { method: 'POST', body: {}, useServiceRole: false }
  );
  return Boolean(authStatus?.hasAdmin);
}

async function maybeSeedBootstrapAdmin(cfg: ResolvedConfig): Promise<boolean> {
  const hasValidService = await ensureServiceRoleStatus(cfg);
  if (!hasValidService) {
    return checkHasAdminInDatabase(cfg);
  }

  const rows = await supabaseRest<AdminUserRow[]>(
    cfg,
    '/admin_users?select=id&role=in.(admin,super_admin)&limit=1',
    { useServiceRole: true, allowAnonFallback: false }
  );
  if (rows.length > 0) return true;

  if (cfg.bootstrapUsername && cfg.bootstrapPassword) {
    const hash = await hashPasswordPbkdf2(cfg.bootstrapPassword);
    await supabaseRest(cfg, '/admin_users', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        username: cfg.bootstrapUsername,
        password_hash: hash,
        role: 'admin',
        must_change_password: false,
      },
      useServiceRole: true,
      allowAnonFallback: false,
    });
    return true;
  }

  return false;
}

async function verifyBearerUser(
  request: Request,
  cfg: ResolvedConfig
): Promise<{ userId: string; email: string; accessToken: string } | null> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !cfg.supabaseUrl) return null;

  const apiKey = cfg.supabaseAnonKey || cfg.supabaseServiceKey;
  if (!apiKey) return null;

  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;

  const user = (await res.json()) as { id?: string; email?: string };
  if (!user?.id) return null;
  return {
    userId: String(user.id),
    email: String(user.email || ''),
    accessToken: token,
  };
}

async function verifySingleAdminToken(
  token: string,
  cfg: ResolvedConfig,
  hasValidService: boolean
): Promise<VerifiedAdminContext | Response> {
  // Mode A: Service-role configured and verified on server/Worker
  if (hasValidService) {
    // 1. HMAC signed token path (works even before migration 005 admin_sessions table exists)
    if (token.startsWith('v2.') && cfg.sessionSecret) {
      const payload = await verifyHmacSessionToken(token, cfg.sessionSecret);
      if (!payload) {
        return jsonResponse({ error: 'Session expired. Please sign in again.' }, 401);
      }
      const rows = await supabaseRest<AdminUserRow[]>(
        cfg,
        `/admin_users?select=id,username,email,password_hash,role,must_change_password&id=eq.${encodeURIComponent(
          payload.sub
        )}&role=in.(admin,super_admin)&limit=1`,
        { useServiceRole: true, allowAnonFallback: false }
      );
      const adminRow = rows[0];
      if (!adminRow) {
        return jsonResponse({ error: 'Administrator account no longer authorized.' }, 401);
      }
      const currentVer = await computeCredentialVersion(adminRow);
      if (!constantTimeEqual(currentVer, payload.ver)) {
        return jsonResponse(
          { error: 'Credentials changed. Please sign in with your updated credentials.' },
          401
        );
      }
      return {
        id: String(adminRow.id),
        username: String(adminRow.username),
        role: adminRow.role === 'super_admin' ? 'super_admin' : 'admin',
        mustChangePassword: Boolean(adminRow.must_change_password),
        sessionToken: token,
      };
    }

    // 2. Database-backed opaque token in public.admin_sessions
    const tokenHash = await sha256Hex(token);
    try {
      const sessions = await supabaseRest<any[]>(
        cfg,
        `/admin_sessions?select=admin_user_id,expires_at&token_hash=eq.${encodeURIComponent(
          tokenHash
        )}&limit=1`,
        { useServiceRole: true, allowAnonFallback: false }
      );
      const sess = sessions[0];
      if (!sess || new Date(sess.expires_at).getTime() <= Date.now()) {
        return jsonResponse({ error: 'Invalid or expired administrator session.' }, 401);
      }

      const rows = await supabaseRest<AdminUserRow[]>(
        cfg,
        `/admin_users?select=id,username,role,must_change_password&id=eq.${encodeURIComponent(
          String(sess.admin_user_id)
        )}&role=in.(admin,super_admin)&limit=1`,
        { useServiceRole: true, allowAnonFallback: false }
      );
      const adminRow = rows[0];
      if (!adminRow) {
        return jsonResponse({ error: 'Administrator account no longer authorized.' }, 401);
      }

      return {
        id: String(adminRow.id),
        username: String(adminRow.username),
        role: adminRow.role === 'super_admin' ? 'super_admin' : 'admin',
        mustChangePassword: Boolean(adminRow.must_change_password),
        sessionToken: token,
      };
    } catch (err: any) {
      const missingTable =
        err?.code === '42P01' ||
        err?.code === 'PGRST205' ||
        String(err?.message || '').includes('does not exist');
      if (missingTable) {
        return jsonResponse({ error: 'Session expired. Please sign in again.' }, 401);
      }
      throw err;
    }
  }

  // Mode B: Anon/Publishable key only -> verify via Migration 005 RPC & forward x-admin-session header
  try {
    const res = await supabaseRest<{
      valid?: boolean;
      user?: { id?: string; username?: string; role?: string; mustChangePassword?: boolean };
    }>(cfg, '/rpc/verify_admin_session_token', {
      method: 'POST',
      body: { p_token: token },
      useServiceRole: false,
    });
    if (!res?.valid || !res.user?.username) {
      return jsonResponse({ error: 'Invalid or expired administrator session.' }, 401);
    }
    return {
      id: String(res.user.id || ''),
      username: String(res.user.username),
      role: res.user.role === 'super_admin' ? 'super_admin' : 'admin',
      mustChangePassword: Boolean(res.user.mustChangePassword),
      sessionToken: token,
    };
  } catch (err: any) {
    if (err?.code === 'PGRST202' || String(err?.message || '').includes('verify_admin_session_token')) {
      return jsonResponse(
        {
          error:
            'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor (or configure SUPABASE_SERVICE_ROLE_KEY on the server).',
        },
        503
      );
    }
    throw err;
  }
}

async function requireAdmin(
  request: Request,
  cfg: ResolvedConfig
): Promise<VerifiedAdminContext | Response> {
  if (!cfg.supabaseServerReady) {
    return jsonResponse(
      {
        error:
          cfg.supabaseUrlError ||
          'Supabase environment variables are not configured on the server.',
      },
      503
    );
  }

  const tokens = extractAdminSessionTokens(request);
  if (tokens.length === 0) {
    return jsonResponse({ error: 'Administrator sign-in required.' }, 401);
  }

  const hasValidService = await ensureServiceRoleStatus(cfg);
  let lastFailure: Response | null = null;
  for (const token of tokens) {
    const verified = await verifySingleAdminToken(token, cfg, hasValidService);
    if (!(verified instanceof Response)) {
      return verified;
    }
    if (verified.status >= 500) {
      return verified;
    }
    lastFailure = verified;
  }
  return lastFailure || jsonResponse({ error: 'Administrator sign-in required.' }, 401);
}

async function seedDefaultCatalogToSupabase(
  cfg: ResolvedConfig,
  adminSessionToken?: string
): Promise<void> {
  const defaults = createInitialStore();
  const isNumericPk = await detectNumericPkSchema(cfg, adminSessionToken);
  const useServiceRole = Boolean(cfg.supabaseServiceKey);

  await supabaseRest(cfg, '/website_settings?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: buildSettingsDbPayload(defaults.settings),
    adminSessionToken,
    useServiceRole,
  });

  if (isNumericPk) {
    await supabaseRest(cfg, '/categories?on_conflict=slug', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: defaults.categories.map((c) => buildCategoryDbPayload(c, true)),
      adminSessionToken,
      useServiceRole,
    });
    const catRows = await supabaseRest<any[]>(cfg, '/categories?select=id,slug', {
      adminSessionToken,
      useServiceRole,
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
      adminSessionToken,
      useServiceRole,
    });
    return;
  }

  await supabaseRest(cfg, '/categories?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: defaults.categories.map((c) => buildCategoryDbPayload(c, false)),
    adminSessionToken,
    useServiceRole,
  });
  await supabaseRest(cfg, '/products?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates,return=minimal',
    body: defaults.products.map((p) => buildProductDbPayload(p, false)),
    adminSessionToken,
    useServiceRole,
  });
}

async function loadStoreFromSupabase(
  cfg: ResolvedConfig,
  includeAllProducts: boolean,
  adminSessionToken?: string
): Promise<{
  settings: WebsiteSettings;
  categories: Category[];
  products: Product[];
  source: 'supabase';
}> {
  const useServiceRole = Boolean(cfg.supabaseServiceKey);
  const [settingsRows, categoryRows, productRows] = await Promise.all([
    supabaseRest<any[]>(cfg, '/website_settings?select=*&id=eq.1&limit=1', {
      adminSessionToken,
      useServiceRole,
    }),
    supabaseRest<any[]>(cfg, '/categories?select=*&order=display_order.asc', {
      adminSessionToken,
      useServiceRole,
    }),
    supabaseRest<any[]>(
      cfg,
      includeAllProducts
        ? '/products?select=*&order=created_at.desc'
        : '/products?select=*&published=eq.true&order=created_at.desc',
      { adminSessionToken, useServiceRole }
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
    // 1. PUBLIC CONFIG & HEALTH DIAGNOSTICS (Never exposes secrets)
    // ------------------------------------------------------------------
    if (path === '/api/public-config' && method === 'GET') {
      return jsonResponse({
        configured: cfg.supabasePublicReady,
        supabaseUrl: cfg.supabaseUrl || '',
        supabasePublishableKey: cfg.supabaseAnonKey || '',
      });
    }

    if (path === '/api/health' && method === 'GET') {
      const start = Date.now();
      if (!cfg.supabaseServerReady) {
        return jsonResponse({
          ok: false,
          storageMode: 'unconfigured',
          connected: false,
          hasTables: false,
          latencyMs: 0,
          message: cfg.supabaseUrlError
            ? cfg.supabaseUrlError
            : 'Supabase environment variables (SUPABASE_URL / VITE_SUPABASE_URL and key) are not configured on the server.',
        });
      }

      try {
        await ensureServiceRoleStatus(cfg);
        await supabaseRest(cfg, '/website_settings?select=shop_name&limit=1', {
          useServiceRole: Boolean(cfg.supabaseServiceKey),
        });

        const [authRpcReady, lookupRpcReady, profilesReady] = await Promise.all([
          supabaseRest(cfg, '/rpc/get_admin_auth_status', {
            method: 'POST',
            body: {},
            useServiceRole: Boolean(cfg.supabaseServiceKey),
          })
            .then(() => true)
            .catch(() => false),
          supabaseRest(cfg, '/rpc/lookup_order_status', {
            method: 'POST',
            body: { p_order_number: '__HEALTH_CHECK__' },
            useServiceRole: Boolean(cfg.supabaseServiceKey),
          })
            .then(() => true)
            .catch(() => false),
          supabaseRest(cfg, '/customer_profiles?select=id&limit=1', {
            useServiceRole: Boolean(cfg.supabaseServiceKey),
          })
            .then(() => true)
            .catch(() => false),
        ]);

        const latencyMs = Date.now() - start;
        const warnings: string[] = [];
        if (cfg.supabaseUrlRepaired) {
          warnings.push(
            'Configured SUPABASE_URL / VITE_SUPABASE_URL is missing ".co" (auto-repaired at runtime — update env var to include ".co").'
          );
        }
        if (cfg.serviceKeyMismatch) {
          warnings.push(
            'Configured SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project or is invalid (ignored; update or remove it in Worker secrets).'
          );
        }
        if (!lookupRpcReady || !profilesReady) {
          warnings.push(
            'Run supabase/migrations/004_supabase_auth_and_rls_hardening.sql in Supabase SQL Editor.'
          );
        }
        if (!authRpcReady) {
          warnings.push(
            'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor.'
          );
        }

        return jsonResponse({
          ok: true,
          storageMode: 'supabase',
          connected: true,
          hasTables: true,
          latencyMs,
          supabaseUrlRepaired: cfg.supabaseUrlRepaired || undefined,
          serviceKeyMismatch: cfg.serviceKeyMismatch || undefined,
          migrations: {
            migration004Ready: lookupRpcReady && profilesReady,
            migration005Ready: authRpcReady,
          },
          warnings: warnings.length > 0 ? warnings : undefined,
          message:
            warnings.length > 0
              ? `Connected to shared Supabase PostgreSQL (${latencyMs}ms). Note: ${warnings.join(' ')}`
              : `Connected to shared Supabase PostgreSQL (${latencyMs}ms). All visitors share live data.`,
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
            ? 'Connected to Supabase project, but database tables do not exist yet. Run migrations 003, 004, and 005 in Supabase SQL Editor.'
            : `Supabase connection error: ${err?.message || 'Unknown error'}${detail ? ` [${detail}]` : ''}${hostNote}`,
        });
      }
    }

    // ------------------------------------------------------------------
    // 2. PUBLIC STOREFRONT DATA (Always live Supabase — zero mock fallback)
    // ------------------------------------------------------------------
    if (path === '/api/storefront' && method === 'GET') {
      if (!cfg.supabaseServerReady) {
        return jsonResponse(
          {
            error:
              cfg.supabaseUrlError ||
              'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
            source: 'unconfigured',
          },
          503
        );
      }
      const data = await loadStoreFromSupabase(cfg, false);
      return jsonResponse(data);
    }

    // ------------------------------------------------------------------
    // 3. PUBLIC CHECKOUT VALIDATION & VERIFIED ORDER CREATION
    // ------------------------------------------------------------------
    if (path === '/api/checkout/validate' && method === 'POST') {
      if (!cfg.supabaseServerReady) {
        return jsonResponse({ error: 'Supabase is not configured.' }, 503);
      }
      const body = await parseJsonBody<{ items?: CartItem[]; deliveryZone?: string }>(request);
      if (!body) return jsonResponse({ error: 'Invalid JSON request body.' }, 400);

      const store = await loadStoreFromSupabase(cfg, false);
      const validation = validateCartAgainstCatalog(
        body.items || [],
        store.products,
        store.settings,
        body.deliveryZone
      );
      return jsonResponse(validation);
    }

    if (path === '/api/orders' && method === 'POST') {
      if (!cfg.supabaseServerReady) {
        return jsonResponse(
          { success: false, error: 'Database is not configured for order processing.' },
          503
        );
      }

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
      const caller = await verifyBearerUser(request, cfg);

      const store = await loadStoreFromSupabase(cfg, false);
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

      let rpcRes: any;
      try {
        rpcRes = await supabaseRest<any>(cfg, '/rpc/create_verified_order', {
          method: 'POST',
          body: rpcPayloadWithZone,
          userJwt: caller?.accessToken,
          useServiceRole: !caller?.accessToken && Boolean(cfg.supabaseServiceKey),
        });
      } catch (rpcErr: any) {
        // Fallback for older 12-argument create_verified_order without p_delivery_zone
        if (rpcErr?.code === 'PGRST202' || String(rpcErr?.message || '').includes('create_verified_order')) {
          const { p_delivery_zone: _omit, ...rpcPayload12 } = rpcPayloadWithZone;
          rpcRes = await supabaseRest<any>(cfg, '/rpc/create_verified_order', {
            method: 'POST',
            body: rpcPayload12,
            userJwt: caller?.accessToken,
            useServiceRole: !caller?.accessToken && Boolean(cfg.supabaseServiceKey),
          });
        } else {
          throw rpcErr;
        }
      }

      const createdOrderId =
        rpcRes && typeof rpcRes === 'object' && rpcRes.orderId
          ? String(rpcRes.orderId)
          : orderId;

      if (cfg.supabaseServiceKey) {
        const createdRows = await supabaseRest<any[]>(
          cfg,
          `/orders?select=*&id=eq.${encodeURIComponent(createdOrderId)}&limit=1`,
          { useServiceRole: true }
        );
        if (createdRows[0]) {
          return jsonResponse({ success: true, order: mapSupabaseOrderRow(createdRows[0]) }, 201);
        }
      }

      const now = new Date().toISOString();
      const constructedOrder: Order = {
        id: createdOrderId,
        orderNumber: String(rpcRes?.orderNumber || orderNumber),
        customerName: body.customerName.trim(),
        customerPhone: body.customerPhone.trim(),
        customerEmail: body.customerEmail?.trim() || '',
        deliveryAddress: body.deliveryAddress.trim(),
        city: body.city.trim(),
        postalCode: body.postalCode?.trim() || '',
        orderNotes: body.orderNotes?.trim() || '',
        items: Array.isArray(rpcRes?.items) ? rpcRes.items : validation.items,
        subtotal: Number(rpcRes?.subtotal ?? validation.subtotal),
        shippingFee: Number(rpcRes?.shippingFee ?? validation.shippingFee),
        total: Number(rpcRes?.total ?? validation.total),
        deliveryZone: String(rpcRes?.deliveryZone || validation.deliveryZone),
        status: 'Pending',
        isDemo: false,
        checkoutSource,
        history: Array.isArray(rpcRes?.history)
          ? rpcRes.history
          : [{ status: 'Pending', timestamp: now, note: 'Order verified and confirmed in database' }],
        createdAt: String(rpcRes?.createdAt || now),
        updatedAt: String(rpcRes?.updatedAt || now),
      };

      return jsonResponse({ success: true, order: constructedOrder }, 201);
    }

    // Masked public order lookup (omits PII such as phone, email, street address)
    if (path === '/api/orders/lookup' && method === 'GET') {
      if (!cfg.supabaseServerReady) {
        return jsonResponse({ error: 'Database is not configured.' }, 503);
      }

      const orderNumber = (url.searchParams.get('orderNumber') || '').trim().toUpperCase();
      if (!orderNumber) {
        return jsonResponse({ error: 'Order reference number is required.' }, 400);
      }

      try {
        const masked = await supabaseRest<Order | null>(cfg, '/rpc/lookup_order_status', {
          method: 'POST',
          body: { p_order_number: orderNumber },
          useServiceRole: Boolean(cfg.supabaseServiceKey),
        });
        if (!masked) {
          return jsonResponse({ error: 'No order found matching that order reference.' }, 404);
        }
        return jsonResponse({ order: masked });
      } catch (err: any) {
        if (cfg.supabaseServiceKey) {
          const rows = await supabaseRest<any[]>(
            cfg,
            `/orders?select=*&order_number=eq.${encodeURIComponent(orderNumber)}&limit=1`,
            { useServiceRole: true }
          );
          if (!rows[0]) {
            return jsonResponse({ error: 'No order found matching that order reference.' }, 404);
          }
          const found = mapSupabaseOrderRow(rows[0]);
          return jsonResponse({
            order: {
              ...found,
              customerName: maskCustomerName(found.customerName),
              customerPhone: '',
              customerEmail: '',
              deliveryAddress: '',
              postalCode: '',
              orderNotes: '',
            } satisfies Order,
          });
        }
        throw err;
      }
    }

    // ------------------------------------------------------------------
    // 4. USERNAME & PASSWORD ADMIN AUTHENTICATION ENDPOINTS
    // ------------------------------------------------------------------
    if (path === '/api/admin/status' && method === 'GET') {
      if (!cfg.supabaseServerReady) {
        return jsonResponse({
          needsSetup: false,
          authMode: 'username-password',
          storageMode: 'unconfigured',
          supabaseConfigured: false,
          hasTables: false,
          connectionError:
            cfg.supabaseUrlError ||
            'Supabase URL and API keys are not configured on the server.',
        });
      }

      let hasTables = true;
      let hasAdmin = false;
      let connectionError: string | undefined;

      try {
        await supabaseRest(cfg, '/website_settings?select=shop_name&limit=1', {
          useServiceRole: Boolean(cfg.supabaseServiceKey),
        });
        hasAdmin = await maybeSeedBootstrapAdmin(cfg);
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
          hasAdmin = true; // Do not prompt setup when migration 005 hasn't run yet
          connectionError =
            'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor (or add SUPABASE_SERVICE_ROLE_KEY in Worker secrets) to enable username & password admin login.';
        } else {
          connectionError = err?.message || 'Unable to reach Supabase.';
        }
      }

      return jsonResponse({
        needsSetup: !connectionError && hasTables && !hasAdmin,
        authMode: 'username-password',
        storageMode: 'supabase',
        supabaseConfigured: true,
        hasTables,
        connectionError,
      });
    }

    if (path === '/api/admin/setup' && method === 'POST') {
      if (!verifyAdminMutationOrigin(request)) {
        return jsonResponse({ success: false, error: 'Cross-origin request rejected.' }, 403);
      }
      if (!cfg.supabaseServerReady) {
        return jsonResponse({ success: false, error: 'Supabase is not configured.' }, 503);
      }

      const body = await parseJsonBody<{ username?: string; password?: string }>(request);
      const cleanUsername = (body?.username || '').trim();
      const cleanPassword = body?.password || '';

      if (cleanUsername.length < 3) {
        return jsonResponse(
          { success: false, error: 'Administrator ID must be at least 3 characters.' },
          400
        );
      }
      if (cleanPassword.length < 8) {
        return jsonResponse(
          { success: false, error: 'Password must be at least 8 characters long.' },
          400
        );
      }

      const hasValidService = await ensureServiceRoleStatus(cfg);
      const alreadyHasAdmin = await maybeSeedBootstrapAdmin(cfg);
      if (alreadyHasAdmin) {
        return jsonResponse(
          { success: false, error: 'An administrator account already exists. Please sign in.' },
          409
        );
      }

      if (hasValidService) {
        const passwordHash = await hashPasswordPbkdf2(cleanPassword);
        const inserted = await supabaseRest<AdminUserRow[]>(cfg, '/admin_users', {
          method: 'POST',
          prefer: 'return=representation',
          body: {
            username: cleanUsername,
            password_hash: passwordHash,
            role: 'admin',
            must_change_password: false,
            last_login_at: new Date().toISOString(),
          },
          useServiceRole: true,
          allowAnonFallback: false,
        });
        const created = inserted[0];
        const sessionToken = await createServiceAdminSession(cfg, created);
        return jsonResponse(
          {
            success: true,
            sessionToken,
            user: {
              id: String(created.id),
              username: String(created.username),
              role: created.role === 'super_admin' ? 'super_admin' : 'admin',
              mustChangePassword: false,
            },
          },
          200,
          { 'Set-Cookie': buildAdminSessionCookie(sessionToken, request) }
        );
      }

      let rpcRes: {
        success?: boolean;
        error?: string;
        sessionToken?: string;
        user?: { id?: string; username: string; role: 'admin' | 'super_admin'; mustChangePassword: boolean };
      };
      try {
        rpcRes = await supabaseRest(cfg, '/rpc/setup_initial_admin', {
          method: 'POST',
          body: { p_username: cleanUsername, p_password: cleanPassword },
          useServiceRole: false,
        });
      } catch (err: any) {
        if (err?.code === 'PGRST202' || String(err?.message || '').includes('setup_initial_admin')) {
          return jsonResponse(
            {
              success: false,
              error:
                'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor (or add SUPABASE_SERVICE_ROLE_KEY in Worker secrets) before creating the administrator account.',
            },
            503
          );
        }
        throw err;
      }

      if (!rpcRes?.success || !rpcRes.sessionToken || !rpcRes.user) {
        const statusCode = String(rpcRes?.error || '').toLowerCase().includes('already exists')
          ? 409
          : 400;
        return jsonResponse(
          { success: false, error: rpcRes?.error || 'Unable to complete initial setup.' },
          statusCode
        );
      }

      return jsonResponse(
        { success: true, sessionToken: rpcRes.sessionToken, user: rpcRes.user },
        200,
        { 'Set-Cookie': buildAdminSessionCookie(rpcRes.sessionToken, request) }
      );
    }

    if (path === '/api/admin/login' && method === 'POST') {
      if (!verifyAdminMutationOrigin(request)) {
        return jsonResponse({ success: false, error: 'Cross-origin request rejected.' }, 403);
      }
      if (!cfg.supabaseServerReady) {
        return jsonResponse(
          {
            success: false,
            error: cfg.supabaseUrlError || 'Supabase is not configured on the server.',
          },
          503
        );
      }

      const body = await parseJsonBody<{ username?: string; password?: string }>(request);
      const cleanUsername = (body?.username || '').trim();
      const cleanPassword = body?.password || '';

      if (!cleanUsername || !cleanPassword) {
        return jsonResponse(
          { success: false, error: 'Please enter both Administrator ID and Password.' },
          400
        );
      }

      const hasValidService = await ensureServiceRoleStatus(cfg);

      if (hasValidService) {
        await maybeSeedBootstrapAdmin(cfg);
        const rows = await supabaseRest<AdminUserRow[]>(
          cfg,
          '/admin_users?select=id,auth_user_id,username,email,password_hash,role,must_change_password&role=in.(admin,super_admin)',
          { useServiceRole: true, allowAnonFallback: false }
        );
        const match = rows.find(
          (r) => String(r.username || '').trim().toLowerCase() === cleanUsername.toLowerCase()
        );

        if (!match) {
          return jsonResponse(
            {
              success: false,
              error: 'Invalid administrator credentials. Please check your ID and Password.',
            },
            401
          );
        }

        const passwordOk = await verifyAdminPassword(cfg, cleanPassword, match);
        if (!passwordOk) {
          return jsonResponse(
            {
              success: false,
              error: 'Invalid administrator credentials. Please check your ID and Password.',
            },
            401
          );
        }

        const now = new Date().toISOString();
        await supabaseRest(cfg, `/admin_users?id=eq.${encodeURIComponent(match.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { last_login_at: now, updated_at: now },
          useServiceRole: true,
          allowAnonFallback: false,
        }).catch(() => {});

        const sessionToken = await createServiceAdminSession(cfg, match);
        return jsonResponse(
          {
            success: true,
            sessionToken,
            user: {
              id: String(match.id),
              username: String(match.username),
              role: match.role === 'super_admin' ? 'super_admin' : 'admin',
              mustChangePassword: Boolean(match.must_change_password),
            },
          },
          200,
          { 'Set-Cookie': buildAdminSessionCookie(sessionToken, request) }
        );
      }

      // Mode B: Anon/Publishable key via Migration 005 RPC (preserves existing password hashes)
      let rpcRes: {
        success?: boolean;
        error?: string;
        sessionToken?: string;
        user?: { id?: string; username: string; role: 'admin' | 'super_admin'; mustChangePassword: boolean };
      };
      try {
        rpcRes = await supabaseRest(cfg, '/rpc/login_admin_with_username', {
          method: 'POST',
          body: { p_username: cleanUsername, p_password: cleanPassword },
          useServiceRole: false,
        });

        // If DB is still empty and user signed in with configured ADMIN_BOOTSTRAP_* env vars, seed once atomically
        if (
          (!rpcRes?.success || !rpcRes.user) &&
          cfg.bootstrapUsername &&
          cfg.bootstrapPassword &&
          cleanUsername.toLowerCase() === cfg.bootstrapUsername.trim().toLowerCase() &&
          constantTimeEqual(cleanPassword, cfg.bootstrapPassword)
        ) {
          const authStatus = await supabaseRest<{ hasAdmin?: boolean }>(
            cfg,
            '/rpc/get_admin_auth_status',
            { method: 'POST', body: {}, useServiceRole: false }
          ).catch(() => ({ hasAdmin: true }));
          if (!authStatus?.hasAdmin && cleanUsername.length >= 3 && cleanPassword.length >= 8) {
            const seeded = await supabaseRest<typeof rpcRes>(cfg, '/rpc/setup_initial_admin', {
              method: 'POST',
              body: { p_username: cleanUsername, p_password: cleanPassword },
              useServiceRole: false,
            });
            if (seeded?.success && seeded.sessionToken && seeded.user) {
              rpcRes = seeded;
            }
          }
        }
      } catch (err: any) {
        if (err?.code === 'PGRST202' || String(err?.message || '').includes('login_admin_with_username')) {
          return jsonResponse(
            {
              success: false,
              error:
                'Run supabase/migrations/005_restore_username_auth.sql in Supabase SQL Editor (or add SUPABASE_SERVICE_ROLE_KEY in Worker secrets) to log in with username & password.',
            },
            503
          );
        }
        throw err;
      }

      if (!rpcRes?.success || !rpcRes.sessionToken || !rpcRes.user) {
        return jsonResponse(
          {
            success: false,
            error:
              rpcRes?.error ||
              'Invalid administrator credentials. Please check your ID and Password.',
          },
          401
        );
      }

      return jsonResponse(
        { success: true, sessionToken: rpcRes.sessionToken, user: rpcRes.user },
        200,
        { 'Set-Cookie': buildAdminSessionCookie(rpcRes.sessionToken, request) }
      );
    }

    if (path === '/api/admin/logout' && method === 'POST') {
      if (!verifyAdminMutationOrigin(request)) {
        return jsonResponse({ success: false, error: 'Cross-origin request rejected.' }, 403);
      }
      const tokens = extractAdminSessionTokens(request);
      if (tokens.length > 0 && cfg.supabaseServerReady) {
        const hasValidService = await ensureServiceRoleStatus(cfg).catch(() => false);
        for (const token of tokens) {
          try {
            if (hasValidService && !token.startsWith('v2.')) {
              const tokenHash = await sha256Hex(token);
              await supabaseRest(
                cfg,
                `/admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`,
                { method: 'DELETE', prefer: 'return=minimal', useServiceRole: true, allowAnonFallback: false }
              );
            } else if (!hasValidService) {
              await supabaseRest(cfg, '/rpc/logout_admin_session_token', {
                method: 'POST',
                body: { p_token: token },
                useServiceRole: false,
              });
            }
          } catch {
            // ignore cleanup failures on logout
          }
        }
      }

      return jsonResponse(
        { success: true },
        200,
        { 'Set-Cookie': clearAdminSessionCookie(request) }
      );
    }

    if (path === '/api/admin/session' && method === 'GET') {
      const auth = await requireAdmin(request, cfg);
      if (auth instanceof Response) return auth;
      return jsonResponse({
        valid: true,
        user: {
          id: auth.id,
          username: auth.username,
          role: auth.role,
          mustChangePassword: auth.mustChangePassword,
        },
      });
    }

    // ------------------------------------------------------------------
    // 5. PROTECTED ADMIN ROUTES (Verified Admin Session Required)
    // ------------------------------------------------------------------
    if (path.startsWith('/api/admin/')) {
      if (method !== 'GET' && method !== 'HEAD' && !verifyAdminMutationOrigin(request)) {
        return jsonResponse({ error: 'Cross-origin request rejected.' }, 403);
      }

      const auth = await requireAdmin(request, cfg);
      if (auth instanceof Response) return auth;

      const useServiceRole = Boolean(cfg.supabaseServiceKey);

      if (path === '/api/admin/change-password' && method === 'POST') {
        const body = await parseJsonBody<{
          currentPassword?: string;
          newPassword?: string;
          newUsername?: string;
        }>(request);

        const currentPassword = body?.currentPassword || '';
        const newPassword = (body?.newPassword || '').trim();
        const newUsername = (body?.newUsername || '').trim();

        if (!currentPassword) {
          return jsonResponse({ success: false, error: 'Current password is required.' }, 400);
        }
        if (!newPassword && !newUsername) {
          return jsonResponse(
            { success: false, error: 'Enter a new username, a new password, or both.' },
            400
          );
        }
        if (newUsername && newUsername.length < 3) {
          return jsonResponse(
            { success: false, error: 'Administrator ID must be at least 3 characters.' },
            400
          );
        }
        if (newPassword && newPassword.length < 8) {
          return jsonResponse(
            { success: false, error: 'New password must be at least 8 characters long.' },
            400
          );
        }

        if (useServiceRole) {
          const rows = await supabaseRest<AdminUserRow[]>(
            cfg,
            `/admin_users?select=id,auth_user_id,username,email,password_hash,role,must_change_password&id=eq.${encodeURIComponent(
              auth.id
            )}&limit=1`,
            { useServiceRole: true, allowAnonFallback: false }
          );
          const adminRow = rows[0];
          if (!adminRow) {
            return jsonResponse({ success: false, error: 'Administrator record not found.' }, 404);
          }

          const currentValid = await verifyAdminPassword(cfg, currentPassword, adminRow);
          if (!currentValid) {
            return jsonResponse({ success: false, error: 'Current password is incorrect.' }, 401);
          }

          const nextUsername = newUsername || adminRow.username;
          const nextHash = newPassword
            ? await hashPasswordPbkdf2(newPassword)
            : adminRow.password_hash;
          const now = new Date().toISOString();

          try {
            await supabaseRest(cfg, `/admin_users?id=eq.${encodeURIComponent(adminRow.id)}`, {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: {
                username: nextUsername,
                password_hash: nextHash,
                must_change_password: false,
                updated_at: now,
              },
              useServiceRole: true,
              allowAnonFallback: false,
            });
          } catch (updErr: any) {
            if (updErr?.code === '23505') {
              return jsonResponse(
                { success: false, error: 'That administrator username is already in use.' },
                409
              );
            }
            throw updErr;
          }

          // Issue fresh session cookie & token if using HMAC fallback so credential hash update stays valid
          const updatedRow: AdminUserRow = {
            ...adminRow,
            username: nextUsername,
            password_hash: nextHash,
            must_change_password: false,
          };
          let extraHeaders: Record<string, string> | undefined;
          let refreshedToken: string | undefined;
          if (auth.sessionToken.startsWith('v2.') && cfg.sessionSecret) {
            refreshedToken = await createServiceAdminSession(cfg, updatedRow);
            extraHeaders = { 'Set-Cookie': buildAdminSessionCookie(refreshedToken, request) };
          }

          return jsonResponse(
            {
              success: true,
              ...(refreshedToken ? { sessionToken: refreshedToken } : {}),
              user: {
                id: String(updatedRow.id),
                username: nextUsername,
                role: updatedRow.role === 'super_admin' ? 'super_admin' : 'admin',
                mustChangePassword: false,
              },
            },
            200,
            extraHeaders
          );
        }

        const rpcRes = await supabaseRest<{
          success?: boolean;
          error?: string;
          user?: { id?: string; username: string; role: 'admin' | 'super_admin'; mustChangePassword: boolean };
        }>(cfg, '/rpc/change_admin_credentials_with_token', {
          method: 'POST',
          body: {
            p_token: auth.sessionToken,
            p_current_password: currentPassword,
            p_new_password: newPassword || null,
            p_new_username: newUsername || null,
          },
          useServiceRole: false,
        });

        if (!rpcRes?.success || !rpcRes.user) {
          return jsonResponse(
            { success: false, error: rpcRes?.error || 'Failed to update credentials.' },
            rpcRes?.error?.toLowerCase().includes('incorrect') ? 401 : 400
          );
        }

        return jsonResponse({ success: true, user: rpcRes.user });
      }

      if (path === '/api/admin/dashboard' && method === 'GET') {
        const store = await loadStoreFromSupabase(cfg, true, auth.sessionToken);
        const orderRows = await supabaseRest<any[]>(
          cfg,
          '/orders?select=*&order=created_at.desc',
          { adminSessionToken: auth.sessionToken, useServiceRole }
        );
        const orders = orderRows.map(mapSupabaseOrderRow);

        return jsonResponse({
          settings: store.settings,
          categories: store.categories,
          products: store.products,
          orders,
          statistics: computeStatistics(store.products, orders),
          storageMode: 'supabase',
        });
      }

      if (path === '/api/admin/settings' && method === 'PUT') {
        const body = await parseJsonBody<Partial<WebsiteSettings>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);

        const current = await loadStoreFromSupabase(cfg, true, auth.sessionToken);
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

        const payload = buildSettingsDbPayload(merged);
        const rows = await supabaseRest<any[]>(cfg, '/website_settings?on_conflict=id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=representation',
          body: payload,
          adminSessionToken: auth.sessionToken,
          useServiceRole,
        });
        return jsonResponse({
          settings: rows[0] ? mapSupabaseSettingsRow(rows[0]) : merged,
        });
      }

      if (path === '/api/admin/products' && method === 'POST') {
        const body = await parseJsonBody<Partial<Product>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        if (!body.name?.trim()) {
          return jsonResponse({ error: 'Product name is required.' }, 400);
        }

        const now = new Date().toISOString();
        const existingProducts = (await loadStoreFromSupabase(cfg, true, auth.sessionToken)).products;
        const existing = body.id ? existingProducts.find((p) => p.id === body.id) : undefined;

        const cleanImages = (Array.isArray(body.images) ? body.images : existing?.images || [])
          .map((u) => sanitizeImageUrl(u))
          .filter(Boolean);

        const productToSave: Product = {
          id: existing?.id || '',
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
            ? body.categoryIds.map(String)
            : existing?.categoryIds || [],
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

        if (existing) {
          const rows = await supabaseRest<any[]>(
            cfg,
            `/products?id=eq.${encodeURIComponent(existing.id)}`,
            {
              method: 'PATCH',
              prefer: 'return=representation',
              body: buildProductDbPayload(productToSave, true),
              adminSessionToken: auth.sessionToken,
              useServiceRole,
            }
          );
          return jsonResponse({
            product: rows[0] ? mapSupabaseProductRow(rows[0]) : { ...productToSave, id: existing.id },
          });
        }

        const isNumericPk = await detectNumericPkSchema(cfg, auth.sessionToken);
        const generatedId = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        let rows: any[];
        try {
          rows = await supabaseRest<any[]>(cfg, '/products', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildProductDbPayload(
              { ...productToSave, id: isNumericPk ? '' : generatedId },
              isNumericPk
            ),
            adminSessionToken: auth.sessionToken,
            useServiceRole,
          });
        } catch (insertErr: any) {
          const isBigintErr =
            !isNumericPk &&
            (insertErr?.code === '22P02' ||
              String(insertErr?.message || '').toLowerCase().includes('bigint'));
          if (!isBigintErr) throw insertErr;
          numericSchemaCache.set(cfg.supabaseUrl, true);
          rows = await supabaseRest<any[]>(cfg, '/products', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildProductDbPayload({ ...productToSave, id: '' }, true),
            adminSessionToken: auth.sessionToken,
            useServiceRole,
          });
        }
        return jsonResponse({
          product: rows[0] ? mapSupabaseProductRow(rows[0]) : productToSave,
        });
      }

      if (path.startsWith('/api/admin/products/') && method === 'DELETE') {
        const productId = decodeURIComponent(path.slice('/api/admin/products/'.length));
        if (!productId) return jsonResponse({ error: 'Product ID is required.' }, 400);

        await supabaseRest(cfg, `/products?id=eq.${encodeURIComponent(productId)}`, {
          method: 'DELETE',
          prefer: 'return=minimal',
          adminSessionToken: auth.sessionToken,
          useServiceRole,
        });
        return jsonResponse({ success: true });
      }

      if (path === '/api/admin/categories' && method === 'POST') {
        const body = await parseJsonBody<Partial<Category>>(request);
        if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        if (!body.name?.trim()) {
          return jsonResponse({ error: 'Category name is required.' }, 400);
        }

        const store = await loadStoreFromSupabase(cfg, true, auth.sessionToken);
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

        if (existing) {
          const rows = await supabaseRest<any[]>(
            cfg,
            `/categories?id=eq.${encodeURIComponent(existing.id)}`,
            {
              method: 'PATCH',
              prefer: 'return=representation',
              body: buildCategoryDbPayload(categoryToSave, true),
              adminSessionToken: auth.sessionToken,
              useServiceRole,
            }
          );
          return jsonResponse({
            category: rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave,
          });
        }

        const isNumericPk = await detectNumericPkSchema(cfg, auth.sessionToken);
        let rows: any[];
        try {
          rows = await supabaseRest<any[]>(cfg, '/categories', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildCategoryDbPayload(categoryToSave, isNumericPk),
            adminSessionToken: auth.sessionToken,
            useServiceRole,
          });
        } catch (insertErr: any) {
          const isBigintErr =
            !isNumericPk &&
            (insertErr?.code === '22P02' ||
              String(insertErr?.message || '').toLowerCase().includes('bigint'));
          if (!isBigintErr) throw insertErr;
          numericSchemaCache.set(cfg.supabaseUrl, true);
          rows = await supabaseRest<any[]>(cfg, '/categories', {
            method: 'POST',
            prefer: 'return=representation',
            body: buildCategoryDbPayload(categoryToSave, true),
            adminSessionToken: auth.sessionToken,
            useServiceRole,
          });
        }
        return jsonResponse({
          category: rows[0] ? mapSupabaseCategoryRow(rows[0]) : categoryToSave,
        });
      }

      if (path === '/api/admin/categories/reorder' && method === 'POST') {
        const body = await parseJsonBody<{ categoryIds?: string[] }>(request);
        if (!body || !Array.isArray(body.categoryIds)) {
          return jsonResponse({ error: 'categoryIds array is required.' }, 400);
        }

        const now = new Date().toISOString();
        await Promise.all(
          body.categoryIds.map((id, idx) =>
            supabaseRest(cfg, `/categories?id=eq.${encodeURIComponent(id)}`, {
              method: 'PATCH',
              prefer: 'return=minimal',
              body: { display_order: idx + 1, updated_at: now },
              adminSessionToken: auth.sessionToken,
              useServiceRole,
            })
          )
        );
        return jsonResponse({ success: true });
      }

      if (path.startsWith('/api/admin/categories/') && method === 'DELETE') {
        const categoryId = decodeURIComponent(path.slice('/api/admin/categories/'.length));
        const body = (await parseJsonBody<{ reassignToId?: string }>(request)) || {};
        const reassignToId = body.reassignToId;

        const store = await loadStoreFromSupabase(cfg, true, auth.sessionToken);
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
              adminSessionToken: auth.sessionToken,
              useServiceRole,
            });
          })
        );

        await supabaseRest(cfg, `/categories?id=eq.${encodeURIComponent(categoryId)}`, {
          method: 'DELETE',
          prefer: 'return=minimal',
          adminSessionToken: auth.sessionToken,
          useServiceRole,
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

        const rows = await supabaseRest<any[]>(
          cfg,
          `/orders?select=*&id=eq.${encodeURIComponent(orderId)}&limit=1`,
          { adminSessionToken: auth.sessionToken, useServiceRole }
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
          adminSessionToken: auth.sessionToken,
          useServiceRole,
        });

        if (body.status === 'Cancelled' && !wasCancelled) {
          for (const item of order.items) {
            const prodRows = await supabaseRest<any[]>(
              cfg,
              `/products?select=id,stock&id=eq.${encodeURIComponent(item.productId)}&limit=1`,
              { adminSessionToken: auth.sessionToken, useServiceRole }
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
                  adminSessionToken: auth.sessionToken,
                  useServiceRole,
                }
              );
            }
          }
        }

        return jsonResponse({ success: true, order });
      }

      if (path === '/api/admin/orders/demo' && method === 'DELETE') {
        const rows = await supabaseRest<any[]>(cfg, '/orders?is_demo=eq.true', {
          method: 'DELETE',
          prefer: 'return=representation',
          adminSessionToken: auth.sessionToken,
          useServiceRole,
        });
        return jsonResponse({ success: true, clearedCount: rows.length });
      }

      if (path === '/api/admin/seed-defaults' && method === 'POST') {
        await seedDefaultCatalogToSupabase(cfg, auth.sessionToken);
        return jsonResponse({ success: true, storageMode: 'supabase' });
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
        const objectPath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

        const storageApiKey = useServiceRole
          ? cfg.supabaseServiceKey
          : cfg.supabaseAnonKey || cfg.supabaseServiceKey;

        const uploadHeaders: Record<string, string> = {
          ...buildSupabaseHeaders(storageApiKey),
          'Content-Type': file.type,
          'x-upsert': 'true',
          'cache-control': '31536000',
        };
        if (!useServiceRole && auth.sessionToken) {
          uploadHeaders['x-admin-session'] = auth.sessionToken;
        }

        let uploadRes: Response;
        try {
          uploadRes = await fetch(
            `${cfg.supabaseUrl}/storage/v1/object/fashion-assets/${objectPath}`,
            {
              method: 'POST',
              headers: uploadHeaders,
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
