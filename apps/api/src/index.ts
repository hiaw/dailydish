import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { corsMiddleware } from './middleware/cors';
import { rateLimitMiddleware } from './middleware/rate-limit';
import { authMiddleware } from './middleware/auth';
import health from './routes/health';
import { payments, webhooks } from './routes/payments';
import { provisioning } from './routes/provisioning';
import { agent } from './routes/agent';
import { onboarding } from './routes/onboarding';
import { inventory } from './routes/inventory';
import { meals } from './routes/meals';
import { account } from './routes/account';
import { startCronScheduler } from './services/cron';
import { auth } from '@dailydish/auth';

const app = new Hono();

app.use('*', corsMiddleware);
app.use('*', rateLimitMiddleware);

app.on(['POST', 'GET'], '/api/auth/**', (c) => auth.handler(c.req.raw));

app.route('/api/webhooks', webhooks);

app.use('/api/*', async (c, next) => {
  if (c.req.path.startsWith('/api/auth/') || c.req.path.startsWith('/api/webhooks/')) {
    return next();
  }
  return authMiddleware(c, next);
});

app.route('/health', health);
app.route('/api/payments', payments);
app.route('/api/onboarding', onboarding);
app.route('/api/agent', provisioning);
app.route('/api/agent', agent);
app.route('/api/agent', inventory);
app.route('/api/agent', meals);
app.route('/api/account', account);

if (process.env.NODE_ENV === 'production') {
  startCronScheduler();
}

serve({
  fetch: app.fetch,
  port: Number(process.env.PORT) || 3000,
});
