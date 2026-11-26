import { defineConfig } from "vite";

// Tauri v2 프론트엔드 Vite 빌드 설정
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
  },
});
