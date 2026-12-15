/**
 * SLDM Kanban — HTTP Security Headers Middleware
 */

export async function securityHeadersMiddleware(c, next) {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const path = new URL(c.req.url).pathname;
  if (path.startsWith('/api/') || path.startsWith('/auth/')) {
    c.header('Cache-Control', 'no-store, max-age=0');
  }
}
