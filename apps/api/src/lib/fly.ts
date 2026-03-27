const FLY_API_BASE = "https://api.machines.dev/v1";

function getToken(): string {
  const token = process.env.FLY_API_TOKEN;
  if (!token) {
    throw new Error("FLY_API_TOKEN environment variable is not set");
  }
  return token;
}

function getAppName(): string {
  const appName = process.env.FLY_AGENT_APP_NAME;
  if (!appName) {
    throw new Error("FLY_AGENT_APP_NAME environment variable is not set");
  }
  return appName;
}

function headers(): Record<string, string> {
  return {
    Authorization: `Bearer ${getToken()}`,
    "Content-Type": "application/json",
  };
}

class FlyApiError extends Error {
  public readonly status: number;
  public readonly body: string;

  constructor(message: string, status: number, body: string) {
    super(message);
    this.name = "FlyApiError";
    this.status = status;
    this.body = body;
  }
}

async function flyFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const url = `${FLY_API_BASE}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: { ...headers(), ...(options.headers as Record<string, string>) },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "Unable to read response body");
    throw new FlyApiError(
      `Fly API request failed: ${res.status} ${res.statusText} — ${path}`,
      res.status,
      body
    );
  }

  return res;
}

export type MachineConfig = {
  name: string;
  image: string;
  cpus?: number;
  memoryMb?: number;
  env?: Record<string, string>;
};

export type MachineResponse = {
  id: string;
  name: string;
  state: string;
};

export type MachineStatus = {
  id: string;
  state: string;
  primaryStatus: string;
};

export async function createMachine(
  userId: string,
  config: MachineConfig
): Promise<MachineResponse> {
  const appName = getAppName();

  const body = {
    name: `agent-${userId}`,
    config: {
      image: config.image,
      guest: {
        cpu_kind: "shared",
        cpus: config.cpus ?? 1,
        memory_mb: config.memoryMb ?? 256,
      },
      auto_destroy: false,
      restart: {
        policy: "on-failure",
        max_retries: 3,
      },
      services: [
        {
          protocol: "tcp",
          internal_port: 8080,
          ports: [],
        },
      ],
      env: {
        USER_ID: userId,
        DATABASE_URL: process.env.DATABASE_URL ?? "",
        ...config.env,
      },
    },
  };

  const res = await flyFetch(`/apps/${appName}/machines`, {
    method: "POST",
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as Record<string, unknown>;

  return {
    id: data.id as string,
    name: data.name as string,
    state: data.state as string,
  };
}

export async function startMachine(machineId: string): Promise<void> {
  const appName = getAppName();
  await flyFetch(`/apps/${appName}/machines/${machineId}/start`, {
    method: "POST",
  });
}

export async function stopMachine(machineId: string): Promise<void> {
  const appName = getAppName();
  await flyFetch(`/apps/${appName}/machines/${machineId}/stop`, {
    method: "POST",
    body: JSON.stringify({ signal: "SIGTERM", timeout: "30s" }),
  });
}

export async function destroyMachine(machineId: string): Promise<void> {
  const appName = getAppName();
  await flyFetch(`/apps/${appName}/machines/${machineId}`, {
    method: "DELETE",
  });
}

export async function getMachineStatus(
  machineId: string
): Promise<MachineStatus> {
  const appName = getAppName();
  const res = await flyFetch(`/apps/${appName}/machines/${machineId}`, {
    method: "GET",
  });

  const data = (await res.json()) as Record<string, unknown>;

  return {
    id: data.id as string,
    state: data.state as string,
    primaryStatus: (data.state as string) ?? "unknown",
  };
}
