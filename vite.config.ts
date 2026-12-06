import { defineConfig } from "vite";

// Static single-page app: deployable to GitHub Pages or any static host so
// judges can open the working demo without installing anything.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});
