import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        bank: resolve(__dirname, "bank-transfer.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 8101,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.DEMO_BACKEND_URL || "http://127.0.0.1:9101",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
