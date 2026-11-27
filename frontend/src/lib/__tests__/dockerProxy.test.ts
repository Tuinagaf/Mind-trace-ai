import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(__dirname, "../../../..");

describe("Docker frontend proxy configuration", () => {
  it("passes ARG BACKEND_URL and ENV BACKEND_URL before RUN npm run build in frontend/Dockerfile", () => {
    const dockerfile = fs.readFileSync(path.join(repoRoot, "frontend/Dockerfile"), "utf-8");
    const argIdx = dockerfile.indexOf("ARG BACKEND_URL");
    const envIdx = dockerfile.indexOf("ENV BACKEND_URL");
    const buildIdx = dockerfile.indexOf("RUN npm run build");

    expect(argIdx).toBeGreaterThan(-1);
    expect(envIdx).toBeGreaterThan(argIdx);
    expect(buildIdx).toBeGreaterThan(envIdx);
  });

  it("configures build.args.BACKEND_URL=http://backend:8000 for frontend in docker-compose.demo.yml", () => {
    const compose = fs.readFileSync(path.join(repoRoot, "docker-compose.demo.yml"), "utf-8");
    expect(compose).toMatch(/args:\s*\n\s*BACKEND_URL:\s*http:\/\/backend:8000/);
  });

  it("uses process.env.BACKEND_URL in frontend/next.config.mjs rewrites", () => {
    const nextConfig = fs.readFileSync(path.join(repoRoot, "frontend/next.config.mjs"), "utf-8");
    expect(nextConfig).toContain("process.env.BACKEND_URL");
  });
});
