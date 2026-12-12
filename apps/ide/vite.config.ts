import { toolchainBundle, yowaspAssets } from "@klisson/toolchain/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * The built IDE runs under the Content Security Policy that the toolchain's
 * browser check (packages/toolchain/check) verified the toolchain under:
 * WebAssembly compilation is allowed ('wasm-unsafe-eval'); JavaScript eval,
 * inline scripts and other origins are not. Not applied by the dev server,
 * whose hot reloading needs inline scripts.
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
  name: "ide-content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
      injectTo: "head-prepend",
    },
  ],
});

const ide = defineConfig({
  plugins: [
    react(),
    // The compiler worker loads @yowasp/clang from the verified bundle only,
    // and the bundle is served from /toolchain/<bundle ID>/ (packages/toolchain).
    yowaspAssets(),
    toolchainBundle(),
    contentSecurityPolicy(),
  ],
  // Pre-bundling would hide @yowasp/clang's file URLs from yowaspAssets().
  optimizeDeps: { exclude: ["@yowasp/clang"] },
  worker: { format: "es", plugins: () => [yowaspAssets()] },
});

// IDE-01 design study. Normal builds still have just one entry point.
export default defineConfig(({ mode }) =>
  mode === "studio"
    ? { ...ide, build: { outDir: "dist/studio", rolldownOptions: { input: "studio.html" } } }
    : ide,
);
