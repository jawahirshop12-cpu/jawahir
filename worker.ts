import { handleApiRequest, type EnvRecord } from './server/api';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS: AssetsBinding;
  [key: string]: unknown;
}

function extractEnvStrings(env: WorkerEnv): EnvRecord {
  const out: EnvRecord = {};
  for (const [key, val] of Object.entries(env)) {
    if (typeof val === 'string') {
      out[key] = val;
    }
  }
  return out;
}

function applyStaticCacheHeaders(pathname: string, assetResponse: Response): Response {
  const headers = new Headers(assetResponse.headers);
  const contentType = (headers.get('content-type') || '').toLowerCase();

  if (
    pathname === '/' ||
    pathname === '/index.html' ||
    contentType.includes('text/html')
  ) {
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    headers.set('CDN-Cache-Control', 'no-store');
    headers.set('Pragma', 'no-cache');
  } else if (pathname.startsWith('/assets/')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    headers.set('Cache-Control', 'public, max-age=3600, must-revalidate');
  }

  headers.set('X-Content-Type-Options', 'nosniff');

  return new Response(assetResponse.body, {
    status: assetResponse.status,
    statusText: assetResponse.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, extractEnvStrings(env));
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return applyStaticCacheHeaders(url.pathname, assetResponse);
  },
};
