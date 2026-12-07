import { defineConfig, type Plugin } from "vite";

/**
 * Production builds carry a Content Security Policy that allows WebAssembly
 * compilation ('wasm-unsafe-eval') but no JavaScript eval, inline scripts or
 * third-party origins. The dev server is left without it so HMR keeps working.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const contentSecurityPolicy = (): Plugin => ({
  name: "web01-content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
      injectTo: "head-prepend",
    },
  ],
});

export default defineConfig({
  plugins: [contentSecurityPolicy()],
  // The toolchain locates its .wasm and .tar assets relative to its own module.
  optimizeDeps: { exclude: ["@yowasp/clang"] },
  worker: { format: "es" },
  // No data: URLs: every toolchain file is fetched from this origin, which the CSP allows.
  build: { target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 1024 },
  preview: { port: 4173, strictPort: true },
});
