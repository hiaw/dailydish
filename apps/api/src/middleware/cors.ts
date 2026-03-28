import { cors } from 'hono/cors';

export const corsMiddleware = cors({
  credentials: true,
  origin: process.env.FRONTEND_URL || 'https://app.dailydish.com',
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
});
