import { MiddlewareHandler } from 'hono';

const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

export const rateLimitMiddleware: MiddlewareHandler = async (c, next) => {
  const ip = c.req.header('x-forwarded-for') || 'unknown';
  const now = Date.now();
  const limit = 100;
  const windowMs = 60 * 1000;

  const record = rateLimitMap.get(ip) || { count: 0, resetTime: now + windowMs };

  if (now > record.resetTime) {
    record.count = 0;
    record.resetTime = now + windowMs;
  }

  if (record.count >= limit) {
    return c.json({ error: 'Too Many Requests' }, 429);
  }

  record.count++;
  rateLimitMap.set(ip, record);

  await next();
};
