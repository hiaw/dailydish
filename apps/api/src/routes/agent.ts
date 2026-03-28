import { Hono } from 'hono';
import { chatMessageSchema } from '@dailydish/shared';
import { db } from '@dailydish/db';
import { users } from '@dailydish/db';
import { eq } from 'drizzle-orm';
import {
  getAgentUrl,
  sendMessageToAgent,
  wakeAgent,
  AgentNotProvisionedError,
} from '../services/agent-router';

type AppEnv = {
  Variables: {
    userId: string;
    jwtPayload: unknown;
  };
};

const agent = new Hono<AppEnv>();

agent.post('/message', async (c) => {
  const userId = c.get('userId') as string;
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json().catch(() => null);
  if (!body) {
    return c.json({ error: 'Invalid JSON' }, 400);
  }

  const parsed = chatMessageSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
      400,
    );
  }

  let agentInfo: { url: string; status: string };
  try {
    agentInfo = await getAgentUrl(userId);
  } catch (err) {
    if (err instanceof AgentNotProvisionedError) {
      return c.json({ error: 'Agent not provisioned' }, 404);
    }
    console.error('[Agent] Failed to get agent URL:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }

  if (agentInfo.status === 'stopped') {
    wakeAgent(agentInfo.url).then((ok) => {
      if (!ok) {
        console.warn(`[Agent] Wake failed for user ${userId}`);
      }
    });
  }

  if (agentInfo.status !== 'active' && agentInfo.status !== 'stopped') {
    return c.json(
      { error: 'Agent not ready', status: agentInfo.status },
      503,
    );
  }

  let stream: ReadableStream;
  try {
    stream = await sendMessageToAgent(agentInfo.url, parsed.data.content, userId);
  } catch (err) {
    console.error('[Agent] Failed to send message:', err);
    return c.json({ error: 'Failed to communicate with agent' }, 502);
  }

  c.header('Content-Type', 'text/event-stream');
  c.header('Cache-Control', 'no-cache');
  c.header('Connection', 'keep-alive');

  const reader = stream.getReader();
  const decoder = new TextDecoder();

  const responseStream = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }

        const text = decoder.decode(value, { stream: true });
        const chunk = `data: ${JSON.stringify({ content: text })}\n\n`;
        controller.enqueue(new TextEncoder().encode(chunk));
      } catch {
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
      }
    },
  });

  return new Response(responseStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
});

agent.get('/status', async (c) => {
  const userId = c.get('userId') as string;
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const result = await db
    .select({
      flyMachineId: users.fly_machine_id,
      flyMachineStatus: users.fly_machine_status,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (result.length === 0) {
    return c.json({ error: 'User not found' }, 404);
  }

  const user = result[0];

  if (!user.flyMachineId) {
    return c.json({ status: 'not_provisioned' as const });
  }

  type AgentStatus = 'running' | 'stopped' | 'starting' | 'error' | 'not_provisioned';

  const statusMap: Record<string, AgentStatus> = {
    active: 'running',
    stopped: 'stopped',
    starting: 'starting',
    provisioning: 'starting',
    error: 'error',
    failed: 'error',
  };

  const status: AgentStatus = statusMap[user.flyMachineStatus ?? ''] ?? 'error';

  return c.json({ status });
});

export { agent };
