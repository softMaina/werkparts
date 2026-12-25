import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const server = {
  host: "127.0.0.1",
  port: 5173,
  strictPort: true,
  proxy: {
    "/api": {
      target: process.env.API_ORIGIN || "http://127.0.0.1:5088",
      changeOrigin: false,
    },
  },
};
export default defineConfig({
  plugins: [react()],
  base: "/account/",
  server,
  preview: server,
});
