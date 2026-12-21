import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Port 5174 on 127.0.0.1 on purpose: the same origin as the earlier test page, so signs,
// settings and the OpenRouter key saved in this browser carry over.
export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
  preview: { host: "127.0.0.1", port: 5174, strictPort: true },
  build: {
    target: "es2022",
    rollupOptions: { output: { manualChunks: { react: ["react", "react-dom", "zustand"], audio: ["tone"], vision: ["@mediapipe/tasks-vision"] } } },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
