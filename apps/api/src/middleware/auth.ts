import { Context, Next } from 'hono';
import { jwt } from 'hono/jwt';

const JWT_SECRET = process.env.BETTER_AUTH_SECRET || 'development-secret';

export const authMiddleware = async (c: Context, next: Next) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const token = authHeader.split(' ')[1];

  try {
    const payload = await jwt.verify(token, JWT_SECRET);
    c.set('userId', (payload as { sub: string }).sub);
    await next();
  } catch {
    return c.json({ error: 'Unauthorized' }, 401);
  }
};
