// Builds the service worker (sw/sw.ts) into dist/sw.js, as one plain script with no imports.
// Runs after the main build: npm run build.
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: { entry: "sw/sw.ts", formats: ["iife"], name: "portalServiceWorker", fileName: () => "sw.js" },
  },
});
