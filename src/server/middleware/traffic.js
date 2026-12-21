// One bounded counter map per Node process or Worker isolate.
export function minuteLimit(maximum, identify) {
  const counts = new Map();
  let minute = -1;
  return async (c, next) => {
    const now = Date.now();
    const current = Math.floor(now / 60000);
    if (minute !== current) {
      minute = current;
      counts.clear();
    }
    const id = identify(c);
    const key = counts.size >= 4096 && !counts.has(id) ? 'overflow' : id;
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    if (count <= maximum) return next();
    c.header('Retry-After', String(60 - Math.floor(now / 1000) % 60));
    return c.json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please retry shortly.' } }, 429);
  };
}
