/**
 * SLDM Kanban — HTTP Security Headers Middleware
 */

export async function securityHeadersMiddleware(c, next) {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  c.header('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
  const path = new URL(c.req.url).pathname;
  if (path === '/auth/config' && !c.get('newCode') && c.req.method === 'GET' && c.res.ok && !c.res.headers.has('Set-Cookie')) {
    c.header('Cache-Control', 'private, max-age=60');
  } else if (path.startsWith('/api/') || path.startsWith('/auth/')) {
    c.header('Cache-Control', 'no-store, max-age=0');
  }
}
