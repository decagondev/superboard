import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // The screenshot tool points this at a throwaway folder so it never touches your dev data.
    cloudflare(
      process.env.SUPERBOARD_STATE_DIR
        ? { persistState: { path: process.env.SUPERBOARD_STATE_DIR } }
        : undefined
    ),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src/client"),
      "@shared": path.resolve(__dirname, "./src/shared"),
    },
  },
});
