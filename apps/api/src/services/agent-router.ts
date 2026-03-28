import { db } from '@dailydish/db';
import { users } from '@dailydish/db';
import { eq } from 'drizzle-orm';

const AGENT_APP_NAME = 'dailydish-agent';
const AGENT_PORT = 8080;
const WAKE_TIMEOUT_MS = 5_000;

export class AgentNotProvisionedError extends Error {
  constructor(userId: string) {
    super(`Agent not provisioned for user ${userId}`);
    this.name = 'AgentNotProvisionedError';
  }
}

export class AgentNotActiveError extends Error {
  public readonly machineStatus: string;

  constructor(userId: string, status: string) {
    super(`Agent for user ${userId} is not active (status: ${status})`);
    this.name = 'AgentNotActiveError';
    this.machineStatus = status;
  }
}

export async function getAgentUrl(userId: string): Promise<{
  url: string;
  status: string;
}> {
  const result = await db
    .select({
      flyMachineId: users.fly_machine_id,
      flyMachineStatus: users.fly_machine_status,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (result.length === 0) {
    throw new Error(`User ${userId} not found`);
  }

  const user = result[0];

  if (!user.flyMachineId) {
    throw new AgentNotProvisionedError(userId);
  }

  const status = user.flyMachineStatus ?? 'none';

  const url = `http://${user.flyMachineId}.vm.${AGENT_APP_NAME}.internal:${AGENT_PORT}`;
  return { url, status };
}

export async function sendMessageToAgent(
  agentUrl: string,
  message: string,
  userId: string,
): Promise<ReadableStream> {
  const response = await fetch(`${agentUrl}/api/message`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: message, user_id: userId }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => 'Unable to read response');
    throw new Error(
      `Agent returned ${response.status}: ${body}`,
    );
  }

  if (!response.body) {
    throw new Error('Agent response has no body');
  }

  return response.body;
}

export async function wakeAgent(agentUrl: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), WAKE_TIMEOUT_MS);

    const response = await fetch(`${agentUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });

    clearTimeout(timeout);
    return response.ok;
  } catch {
    return false;
  }
}
