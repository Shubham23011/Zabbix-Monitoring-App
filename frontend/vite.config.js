// vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // forward /hosts/* and /unsupported-items to backend
      "/hosts": {
        target: "http://localhost:8000",
        changeOrigin: true,
        secure: false,
      },
      "/unsupported-items": {
        target: "http://localhost:8000",
        changeOrigin: true,
        secure: false,
      }
    }
  }
});
