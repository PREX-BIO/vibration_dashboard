import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  if (command !== "serve") return {};

  const { DASHBOARD_PORT = "5173" } = loadEnv(mode, process.cwd(), "DASHBOARD_PORT");
  const port = Number(DASHBOARD_PORT);
  if (!/^\d+$/.test(DASHBOARD_PORT) || port < 1 || port > 65535) {
    throw new Error("DASHBOARD_PORT는 1부터 65535 사이의 정수여야 합니다.");
  }

  return {
    server: { host: "localhost", port, strictPort: true },
    preview: { port },
  };
});
