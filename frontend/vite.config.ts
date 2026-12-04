import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/auth": {
        target: "http://127.0.0.1:8001",
        changeOrigin: true,
      },
      "/devices": {
        target: "http://127.0.0.1:8001",
        changeOrigin: true,
      },
      "/analytics": {
        target: "http://127.0.0.1:8001",
        changeOrigin: true,
      },
    },
  },
});
