import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  // Experiments are frozen evaluation records with their own toolchain and lockfile.
  globalIgnores([
    "**/dist/",
    "**/coverage/",
    "**/playwright-report/",
    "**/test-results/",
    "experiments/",
  ]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    files: ["**/*.{js,ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // JavaScript config files are not part of a TypeScript project.
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ["apps/ide/src/**/*.{ts,tsx}"],
    languageOptions: {
      globals: globals.browser,
    },
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
  },
  {
    files: ["*.{js,ts}", "apps/*/*.{js,ts}", "apps/*/e2e/**/*.ts", "packages/*/*.{js,ts}"],
    languageOptions: {
      globals: globals.node,
    },
  },
);
