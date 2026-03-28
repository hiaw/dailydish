import { Hono } from 'hono';
import { sendMessageToAgent, getAgentUrl } from '../services/agent-router';

type AppEnv = {
  Variables: {
    userId: string;
  };
};

export const inventory = new Hono<AppEnv>();

inventory.post('/', async (c) => {
  const userId = c.get('userId');
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json();
  if (!body.message || typeof body.message !== 'string') {
    return c.json({ error: 'Invalid message' }, 400);
  }

  try {
    const agentUrl = await getAgentUrl(userId);
    const stream = await sendMessageToAgent(agentUrl, body.message, userId);

    return c.newResponse(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return c.json({ error: message }, 500);
  }
});
