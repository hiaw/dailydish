import { describe, it, expect } from "vitest";
import { auth } from "../server";

describe("auth", () => {
  it("should be created successfully", () => {
    expect(auth).toBeDefined();
  });

  it("should have jwt plugin loaded", () => {
    // Better Auth plugins are stored in the options
    const plugins = auth.options.plugins;
    const hasJwt = plugins?.some((p) => p.id === "jwt");
    expect(hasJwt).toBe(true);
  });
});
