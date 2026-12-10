import type { Linter } from "eslint";
import medusa from "@medusajs/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

// The root command and these rules cover sources, tests (including JS),
// package configuration and scripts. Build outputs and dependencies retain
// the upstream preset's exclusions; test files must not inherit its ignores.
const languageFiles = [
  "packages/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  "*.{js,mjs,cjs,mts,cts}",
];
const testIgnores = new Set([
  "**/__tests__/**", "**/__fixtures__/**", "**/__mocks__/**",
  "**/integration-tests/**", "**/*.spec.*", "**/*.test.*",
]);
const dashboardFiles = ["packages/dashboard/src/**/*.{ts,tsx}"];
const languageRules: Partial<Linter.RulesRecord> = {
  "no-debugger": "error",
  "no-unreachable": "error",
  "no-constant-condition": ["error", { checkLoops: false }],
  "no-cond-assign": ["error", "always"],
  "no-unsafe-finally": "error",
};
export default [
  ...medusa.configs.recommended.map((config) => {
    if (config.files) {
      // Backend architecture conventions belong only to Core product sources.
      return { ...config, files: config.files.map(pattern => ["packages/core/src/**", pattern]) };
    }
    if (config.ignores) {
      return { ...config, ignores: config.ignores.filter(pattern => !testIgnores.has(pattern)) };
    }
    return config;
  }),
  {
    files: languageFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    rules: languageRules,
  },
  // The application template is an independent consumer: configuration and
  // guarded seed invariants use ordinary errors rather than HTTP errors.
  // Keep the shared language checks; Core retains its Medusa error rule.
  {
    files: ["packages/create-manta-app/application/**"],
    rules: { "@medusajs/use-medusa-error-not-generic-error": "off" },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs", parserOptions: { sourceType: "commonjs" } },
  },
  // Register exhaustive-deps for upstream inline directives; enforce hooks.
  {
    files: dashboardFiles,
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error" },
  },
  // Preserved upstream max-len/no-redeclare directives are not enabled here.
  {
    files: dashboardFiles,
    ignores: ["packages/dashboard/src/routes/b2b/**"],
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
];
