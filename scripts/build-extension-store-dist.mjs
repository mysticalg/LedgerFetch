import { spawnSync } from "node:child_process";

const storeOrigin =
  process.env.STORE_APP_ORIGIN ?? "https://ledgerfetch.promptshieldapp.co.uk";

const env = {
  ...process.env,
  APP_ORIGIN: storeOrigin,
  API_ORIGIN: storeOrigin,
  VITE_APP_ORIGIN: storeOrigin,
  VITE_API_ORIGIN: storeOrigin,
};

const result =
  process.platform === "win32"
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", "npm run build --workspace extension"], {
        stdio: "inherit",
        env,
      })
    : spawnSync("npm", ["run", "build", "--workspace", "extension"], {
        stdio: "inherit",
        env,
      });

if (result.status !== 0) {
  throw new Error(`Store extension build failed with exit code ${result.status ?? 1}.`);
}

console.log(`Built extension store dist with origin ${storeOrigin}`);
