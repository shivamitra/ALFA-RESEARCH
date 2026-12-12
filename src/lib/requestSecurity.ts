import net from 'node:net';

export const MAX_API_BODY_BYTES = 64 * 1024; // 64 KB
export const VERCEL_INTERNAL_PATH_PARAM = '__alfa_path' as const;

const FORBIDDEN_FIRST_SEGMENTS = new Set(['_proxy', 'proxy', 'index']);
const SAFE_SEGMENT_PATTERN = /^[a-zA-Z0-9_-]+$/;
const CONTROL_OR_WHITESPACE_PATTERN = /[\u0000-\u0020\u007f]/;
const FORBIDDEN_ENCODED_PATTERN = /%(?:2f|5c|00)/i;

export type HeaderLookup =
  | Headers
  | Record<string, string | string[] | undefined>
  | ((name: string) => string | undefined);

function readHeaderValue(headers: HeaderLookup, name: string): string | null {
  if (typeof headers === 'function') {
    const val = headers(name);
    return typeof val === 'string' ? val : null;
  }
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    return headers.get(name);
  }
  const lower = name.toLowerCase();
  const record = headers as Record<string, string | string[] | undefined>;
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) {
        return v.join(', ');
      }
      return typeof v === 'string' ? v : null;
    }
  }
  return null;
}

function extractRightmostValidIp(rawHeader: string): string | null {
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split(',');
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const candidate = parts[i].trim();
    if (!candidate) {
      continue;
    }
    if (net.isIP(candidate) !== 0) {
      return candidate;
    }
    // Fail closed if the right-most edge hop itself is malformed/invalid rather than
    // walking left into potentially client-spoofed values.
    return null;
  }

  return null;
}

/**
 * Extracts the verified client IP exclusively from Vercel Edge headers.
 *
 * SECURITY ASSUMPTION:
 * - Assumes direct traffic to Vercel's Edge network with NO untrusted reverse proxy
 *   sitting in front of Vercel.
 * - Never falls back to generic `x-forwarded-for`.
 * - Strictly takes the RIGHT-MOST valid IP (edge-appended hop) and fails closed to null
 *   if malformed.
 */
export function extractVerifiedVercelClientIp(headers: HeaderLookup): string | null {
  const vercelForwarded = readHeaderValue(headers, 'x-vercel-forwarded-for');
  if (vercelForwarded !== null) {
    return extractRightmostValidIp(vercelForwarded);
  }

  const realIp = readHeaderValue(headers, 'x-real-ip');
  if (realIp !== null) {
    return extractRightmostValidIp(realIp);
  }

  return null;
}

export function isLocalhostOriginHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]';
}

/**
 * Parses comma-separated HTTPS (or http://localhost / 127.0.0.1 / [::1] in local dev/test
 * when explicitly allowed) origins into a normalized array. Rejects wildcard `*`, credentials,
 * non-root paths, query strings, hashes, and malformed entries.
 */
export function parseStrictAllowedOrigins(
  raw: string | undefined,
  allowInsecureLocalhost = false
): string[] {
  if (!raw || typeof raw !== 'string') {
    return [];
  }
  const origins = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*' || trimmed.includes('*')) {
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      const validProtocol =
        parsed.protocol === 'https:' ||
        (allowInsecureLocalhost &&
          parsed.protocol === 'http:' &&
          isLocalhostOriginHostname(parsed.hostname));
      if (
        validProtocol &&
        parsed.origin === trimmed &&
        !parsed.username &&
        !parsed.password &&
        (parsed.pathname === '' || parsed.pathname === '/') &&
        !parsed.search &&
        !parsed.hash
      ) {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries safely
    }
  }
  return [...origins];
}

/**
 * Derives the incoming request's effective origin from Vercel/Node host headers
 * for same-origin verification (supporting dynamic Vercel Preview & Production URLs).
 */
export function resolveIncomingRequestOrigin(
  headers: HeaderLookup,
  options: { encryptedSocket?: boolean; allowInsecureLocalhost?: boolean } = {}
): string | null {
  const forwardedHost = readHeaderValue(headers, 'x-forwarded-host')?.split(',')[0]?.trim() ?? '';
  const hostHeader = readHeaderValue(headers, 'host')?.trim() ?? '';
  const rawHost = forwardedHost || hostHeader;
  if (!rawHost || CONTROL_OR_WHITESPACE_PATTERN.test(rawHost) || rawHost.includes('/')) {
    return null;
  }

  const forwardedProto =
    readHeaderValue(headers, 'x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() ?? '';

  const protocol =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : options.encryptedSocket === false && options.allowInsecureLocalhost
        ? 'http'
        : 'https';

  try {
    const parsed = new URL(`${protocol}://${rawHost}`);
    if (
      protocol === 'http' &&
      (!options.allowInsecureLocalhost || !isLocalhostOriginHostname(parsed.hostname))
    ) {
      return null;
    }
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export type OriginValidationDecision =
  | { allowed: true; isSameOrigin: boolean; corsOrigin: string | null }
  | { allowed: false; reason: 'MALFORMED_ORIGIN' | 'CROSS_ORIGIN_DENIED' };

/**
 * Validates the browser `Origin` header on API requests:
 * - Missing `Origin` (non-browser/curl/server-to-server) is permitted (authentication still applies).
 * - Malformed `Origin` (`null`, `javascript:...`, paths/credentials) is denied fail-closed.
 * - Verified same-origin requests (Preview or Production) are permitted without requiring static CORS lists.
 * - Cross-origin requests are denied unless exact-matched in `allowedOrigins`.
 */
export function evaluateApiRequestOrigin(params: {
  rawOriginHeader: string | null | undefined;
  incomingOrigin: string | null;
  allowedOrigins: readonly string[];
  allowInsecureLocalhost?: boolean;
}): OriginValidationDecision {
  const browserOrigin =
    typeof params.rawOriginHeader === 'string' ? params.rawOriginHeader.trim() : '';
  if (browserOrigin.length === 0) {
    return { allowed: true, isSameOrigin: false, corsOrigin: null };
  }

  let parsedOrigin: URL | null = null;
  try {
    const candidate = new URL(browserOrigin);
    const validProto =
      candidate.protocol === 'https:' ||
      (params.allowInsecureLocalhost === true &&
        candidate.protocol === 'http:' &&
        isLocalhostOriginHostname(candidate.hostname));
    if (
      validProto &&
      candidate.origin === browserOrigin &&
      !candidate.username &&
      !candidate.password
    ) {
      parsedOrigin = candidate;
    }
  } catch {
    parsedOrigin = null;
  }

  if (!parsedOrigin) {
    return { allowed: false, reason: 'MALFORMED_ORIGIN' };
  }

  if (params.incomingOrigin && parsedOrigin.origin === params.incomingOrigin) {
    return { allowed: true, isSameOrigin: true, corsOrigin: null };
  }

  if (params.allowedOrigins.includes(parsedOrigin.origin)) {
    return { allowed: true, isSameOrigin: false, corsOrigin: parsedOrigin.origin };
  }

  return { allowed: false, reason: 'CROSS_ORIGIN_DENIED' };
}

export type NormalizedVercelPathResult =
  | { ok: true; normalizedUrl: string }
  | { ok: false; status: 400 | 404; error: string; message: string };

function validateAndNormalizeApiRelativePath(
  rawPath: string,
  suffix: string
): NormalizedVercelPathResult {
  if (rawPath.length === 0) {
    // Bare `/api` -> express apiOnlyMode returns clean JSON 404
    return { ok: true, normalizedUrl: `/api${suffix}` };
  }

  if (
    rawPath.length > 512 ||
    rawPath.startsWith('/') ||
    rawPath.includes('\\') ||
    rawPath.includes('//') ||
    rawPath.includes('://') ||
    rawPath.includes('@') ||
    CONTROL_OR_WHITESPACE_PATTERN.test(rawPath) ||
    FORBIDDEN_ENCODED_PATTERN.test(rawPath)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path encoding.',
    };
  }

  if (
    decodedPath.startsWith('/') ||
    decodedPath.includes('\\') ||
    decodedPath.includes('//') ||
    decodedPath.includes('://') ||
    decodedPath.includes('@') ||
    CONTROL_OR_WHITESPACE_PATTERN.test(decodedPath)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  const normalizedRaw = decodedPath.endsWith('/') ? decodedPath.slice(0, -1) : decodedPath;
  if (normalizedRaw.length === 0) {
    return { ok: true, normalizedUrl: `/api${suffix}` };
  }

  const segments = normalizedRaw.split('/');
  if (segments.length === 0 || segments.length > 16) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      !SAFE_SEGMENT_PATTERN.test(segment)
    ) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_REQUEST_PATH',
        message: 'Invalid request path.',
      };
    }
  }

  if (FORBIDDEN_FIRST_SEGMENTS.has(segments[0].toLowerCase())) {
    return {
      ok: false,
      status: 404,
      error: 'NOT_FOUND',
      message: 'API route not found.',
    };
  }

  return {
    ok: true,
    normalizedUrl: `/api/${segments.join('/')}${suffix}`,
  };
}

/**
 * Safely reconstructs `/api/...` URLs for the Vercel single-function Express entrypoint
 * (`/api/index.ts`) from Vercel's `?__alfa_path=` rewrite while preserving original query
 * parameters without collisions and blocking traversal, proxy recursion, or malformed paths.
 *
 * Also applies the exact same strict segment, encoding, null-byte, backslash, and traversal
 * validation to direct `/api/*` paths when invoked without `?__alfa_path=` (e.g. direct tests
 * or if Vercel preserves the original `req.url`).
 */
export function normalizeVercelApiRequestUrl(rawUrl: string | undefined): NormalizedVercelPathResult {
  const input = typeof rawUrl === 'string' && rawUrl.length > 0 ? rawUrl : '/';
  const rawPathname = input.split(/[?#]/, 1)[0];

  if (!rawPathname.startsWith('/')) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request URL.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(input, 'https://alfa.internal');
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request URL.',
    };
  }

  const pathname = parsed.pathname;
  const pathParams = parsed.searchParams.getAll(VERCEL_INTERNAL_PATH_PARAM);

  if (pathParams.length > 1) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  const forwardedParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    if (key !== VERCEL_INTERNAL_PATH_PARAM) {
      forwardedParams.append(key, value);
    }
  }
  const forwardedQuery = forwardedParams.toString();
  const suffix = forwardedQuery ? `?${forwardedQuery}` : '';

  // Case 1: Rewritten via vercel.json `?__alfa_path=...`
  if (pathParams.length === 1) {
    if (rawPathname === '/api/index' || rawPathname === '/api/index/') {
      return validateAndNormalizeApiRelativePath(pathParams[0], suffix);
    }

    if (rawPathname === '/api' || rawPathname === '/api/' || rawPathname.startsWith('/api/')) {
      const rawRelativePath =
        rawPathname === '/api' || rawPathname === '/api/'
          ? ''
          : rawPathname.slice('/api/'.length);

      const pathnameResult = validateAndNormalizeApiRelativePath(rawRelativePath, suffix);
      if (!pathnameResult.ok) {
        return pathnameResult;
      }

      const paramResult = validateAndNormalizeApiRelativePath(pathParams[0], suffix);
      if (!paramResult.ok) {
        return paramResult.status === 400
          ? paramResult
          : {
              ok: false,
              status: 400,
              error: 'INVALID_REQUEST_PATH',
              message: 'Invalid request path.',
            };
      }

      if (pathnameResult.normalizedUrl !== paramResult.normalizedUrl) {
        return {
          ok: false,
          status: 400,
          error: 'INVALID_REQUEST_PATH',
          message: 'Invalid request path.',
        };
      }

      return pathnameResult;
    }

    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  // Case 2: Direct call to `/api/index` without `__alfa_path`
  if (rawPathname === '/api/index' || rawPathname === '/api/index/') {
    return {
      ok: false,
      status: 404,
      error: 'NOT_FOUND',
      message: 'API route not found.',
    };
  }

  // Case 3: Direct `/api` or `/api/...` path (apply identical strict validation using rawPathname
  // before URL dot-segment resolution so `..`, `%2f`, `%5c`, `%00`, `\\`, and `//` cannot bypass).
  if (rawPathname === '/api' || rawPathname === '/api/') {
    return {
      ok: true,
      normalizedUrl: `/api${suffix}`,
    };
  }
  if (rawPathname.startsWith('/api/')) {
    return validateAndNormalizeApiRelativePath(rawPathname.slice('/api/'.length), suffix);
  }

  // Non-`/api` fallback (e.g. `/` or `/healthz` hitting Express apiOnlyMode directly)
  if (
    rawPathname.length > 512 ||
    rawPathname.includes('\\') ||
    rawPathname.includes('//') ||
    rawPathname.includes('@') ||
    CONTROL_OR_WHITESPACE_PATTERN.test(rawPathname) ||
    FORBIDDEN_ENCODED_PATTERN.test(rawPathname) ||
    rawPathname.split('/').some((seg) => seg === '.' || seg === '..')
  ) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST_PATH',
      message: 'Invalid request path.',
    };
  }

  return {
    ok: true,
    normalizedUrl: `${pathname}${suffix}`,
  };
}
