import { readFileSync } from "node:fs";

import { crx } from "@crxjs/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

import createManifest from "./src/manifest";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as {
  version: string;
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiOrigin = env.VITE_API_ORIGIN ?? env.API_ORIGIN ?? "http://localhost:4000";
  const appOrigin = env.VITE_APP_ORIGIN ?? env.APP_ORIGIN ?? apiOrigin;

  return {
    define: {
      "import.meta.env.VITE_API_ORIGIN": JSON.stringify(apiOrigin),
      "import.meta.env.VITE_APP_ORIGIN": JSON.stringify(appOrigin),
    },
    plugins: [
      react(),
      tsconfigPaths(),
      crx({ manifest: createManifest(apiOrigin, appOrigin, version) }),
    ],
  };
});
