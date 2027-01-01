import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Browser ke "/api/..." requests ko backend (port 5000) tak bhej deta hai
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:5000",
    },
  },
});
