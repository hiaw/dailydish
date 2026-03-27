import { createAuthClient } from "better-auth/solid";

export function createClient(baseURL: string) {
  return createAuthClient({
    baseURL,
  });
}
