/**
 * SLDM Kanban — Server Environment Configuration (Pure JavaScript)
 * Normalizes bindings across Cloudflare Workers (`c.env`) and Node.js (`process.env`).
 */

const VALID_ENVIRONMENTS = new Set(['development', 'staging', 'production', 'test']);

/**
 * Resolves and validates runtime configuration from an env source object.
 * @param {Record<string, any>} rawEnv
 * @param {string} [requestOrigin]
 */
export function resolveServerEnv(rawEnv = {}, requestOrigin = 'http://localhost:5173') {
  const raw = String(rawEnv.ENVIRONMENT || rawEnv.NODE_ENV || 'production').trim().toLowerCase();
  const environment = (rawEnv.NODE_ENV === 'production' && raw !== 'staging') || !VALID_ENVIRONMENTS.has(raw)
    ? 'production' : raw;

  const appOrigin = String(rawEnv.APP_ORIGIN || requestOrigin).replace(/\/+$/, '');

  const ttlHoursParsed = Number(rawEnv.SESSION_TTL_HOURS || 168);
  const sessionTtlHours =
    Number.isFinite(ttlHoursParsed) && ttlHoursParsed >= 1 && ttlHoursParsed <= 720
      ? ttlHoursParsed
      : 168;

  const googleClientId = String(rawEnv.GOOGLE_CLIENT_ID || '').trim();
  const googleClientSecret = String(rawEnv.GOOGLE_CLIENT_SECRET || '').trim();
  const googleRedirectUri = String(
    rawEnv.GOOGLE_REDIRECT_URI || `${appOrigin}/auth/callback`
  ).trim();
  const googleAllowedHd = String(rawEnv.GOOGLE_ALLOWED_HD || '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '');

  const hosted = environment === 'production' || environment === 'staging';
  const validOrigin = !hosted || Boolean(
    rawEnv.APP_ORIGIN && appOrigin.startsWith('https://') &&
    googleRedirectUri === appOrigin + '/auth/callback'
  );
  const passwordMode = rawEnv.AUTH_MODE === 'password';
  const googleConfigured = !passwordMode && Boolean(
    validOrigin && googleClientId &&
      googleClientSecret &&
      !googleClientId.startsWith('your-google-') &&
      !googleClientSecret.startsWith('your-google-')
  );

  const devAuthEnabled = !passwordMode && environment === 'test' &&
    rawEnv.ENABLE_DEV_AUTH === 'true' &&
    ['localhost', '127.0.0.1'].includes(new URL(appOrigin).hostname) &&
    new URL(requestOrigin).origin === appOrigin;

  const isSecureCookie =
    environment === 'production' ||
    environment === 'staging' ||
    appOrigin.startsWith('https://');

  const bootstrapAdminEmail = String(rawEnv.BOOTSTRAP_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  const bootstrapAdminName = String(rawEnv.BOOTSTRAP_ADMIN_NAME || 'SLDM Admin').trim();

  return Object.freeze({
    environment,
    appOrigin,
    sessionTtlHours,
    sessionTtlSeconds: Math.floor(sessionTtlHours * 3600),
    isSecureCookie,
    googleClientId,
    googleClientSecret,
    googleRedirectUri,
    googleAllowedHd: googleAllowedHd || null,
    googleConfigured,
    passwordMode,
    devAuthEnabled,
    bootstrapAdminEmail: bootstrapAdminEmail || null,
    bootstrapAdminName,
  });
}
