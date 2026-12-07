import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { yowaspAssets } from "../vite-plugin.ts";

/**
 * The check page runs under the Content Security Policy the IDE will use:
 * WebAssembly compilation is allowed ('wasm-unsafe-eval'), JavaScript eval,
 * inline scripts and other origins are not.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "img-src data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const contentSecurityPolicy = (): Plugin => ({
  name: "check-content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
      injectTo: "head-prepend",
    },
  ],
});

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// `pnpm build` writes the page to dist/check and copies dist/bundle (written
// first by scripts/bundle.ts) next to it, so the page finds /<bundle id>/.
export default defineConfig({
  root: here("."),
  publicDir: here("../dist/bundle"),
  plugins: [yowaspAssets(), contentSecurityPolicy()],
  optimizeDeps: { exclude: ["@yowasp/clang"] },
  worker: { format: "es", plugins: () => [yowaspAssets()] },
  build: {
    outDir: here("../dist/check"),
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0,
  },
  preview: { port: 4174, strictPort: true },
});
