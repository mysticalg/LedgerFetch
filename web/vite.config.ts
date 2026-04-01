import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiOrigin = env.VITE_API_ORIGIN ?? env.API_ORIGIN ?? "http://localhost:4000";

  return {
    define: {
      "import.meta.env.VITE_API_ORIGIN": JSON.stringify(apiOrigin),
    },
    plugins: [react()],
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      port: 5173,
    },
  };
});
