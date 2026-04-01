import { existsSync, mkdirSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const extensionDir = resolve(root, "extension");
const distDir = resolve(extensionDir, "dist");
const outputDir = resolve(root, "output", "chrome-web-store");
const manifestPath = resolve(distDir, "manifest.json");

if (!existsSync(distDir)) {
  throw new Error("Extension build output was not found at extension/dist. Run the build first.");
}

if (!existsSync(manifestPath)) {
  throw new Error("Extension manifest was not found in extension/dist.");
}

mkdirSync(outputDir, { recursive: true });

const packageJson = JSON.parse(
  await readFile(resolve(extensionDir, "package.json"), "utf8"),
);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const version = packageJson.version ?? "0.0.0";
const zipPath = resolve(outputDir, `ledgerfetch-extension-v${version}.zip`);

if (String(manifest.homepage_url ?? "").includes("localhost")) {
  throw new Error("Refusing to package a store build with a localhost homepage_url.");
}

if (JSON.stringify(manifest.host_permissions ?? []).includes("localhost")) {
  throw new Error("Refusing to package a store build with localhost host permissions.");
}

if (existsSync(zipPath)) {
  rmSync(zipPath, { force: true });
}

if (process.platform === "win32") {
  const command = `
    $src = Resolve-Path '${distDir.replace(/'/g, "''")}';
    $dest = '${zipPath.replace(/'/g, "''")}';
    Compress-Archive -Path (Join-Path $src '*') -DestinationPath $dest -Force
  `;
  const result = spawnSync("powershell", ["-NoProfile", "-Command", command], {
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`Compress-Archive failed with exit code ${result.status ?? 1}.`);
  }
} else {
  const result = spawnSync("zip", ["-qr", zipPath, "."], {
    cwd: distDir,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`zip failed with exit code ${result.status ?? 1}.`);
  }
}

console.log(`Created ${zipPath}`);
