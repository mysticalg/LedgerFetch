import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env.production");

const normalizeLoopbackHost = (value, fallbackPort) => {
  const host = value && value !== "0.0.0.0" ? value : "127.0.0.1";
  return `http://${host}:${fallbackPort}`;
};

const parseEnvFile = async () => {
  const raw = await readFile(envPath, "utf8");
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        return [
          line.slice(0, separator),
          line.slice(separator + 1),
        ];
      }),
  );
};

const main = async () => {
  const env = await parseEnvFile();
  const apiOrigin =
    env.API_BIND_ADDRESS && env.API_PUBLISHED_PORT
      ? normalizeLoopbackHost(env.API_BIND_ADDRESS, env.API_PUBLISHED_PORT)
      : env.API_ORIGIN ?? "http://localhost:14000";
  const webOrigin =
    env.WEB_ORIGIN ??
    normalizeLoopbackHost(env.WEB_BIND_ADDRESS, env.WEB_PUBLISHED_PORT ?? "18080");
  const webPort = env.WEB_PUBLISHED_PORT ?? "18080";
  const workerPort = env.WORKER_PUBLISHED_PORT ?? "14100";
  const workerOrigin = normalizeLoopbackHost(env.WORKER_BIND_ADDRESS, workerPort);

  const checks = [
    { name: "API health", url: `${apiOrigin}/health` },
    { name: "API ready", url: `${apiOrigin}/ready` },
    { name: "Web health", url: `${webOrigin}/health` },
    { name: "Public ready", url: `${webOrigin}/ready` },
    { name: "Worker health", url: `${workerOrigin}/health` },
  ];

  for (const check of checks) {
    const response = await fetch(check.url);
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`${check.name} failed with ${response.status}: ${body}`);
    }
    console.log(`${check.name}: ${response.status} ${body}`);
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
