import medusa from "@medusajs/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

// The official preset scopes architecture rules to product code. Tests also
// receive language checks, separately from those Medusa conventions.
// The dashboard is a React admin application, so the backend architecture
// rules do not apply to it. It receives the same language checks instead.
const testFiles = ["packages/*/tests/**/*.ts", "starters/tests/**/*.ts"];
const dashboardFiles = ["packages/b2b-dashboard/src/**/*.{ts,tsx}"];
const languageRules = {
  "no-debugger": "error",
  "no-unreachable": "error",
  "no-constant-condition": ["error", { checkLoops: false }],
  "no-cond-assign": ["error", "always"],
  "no-unsafe-finally": "error",
};
export default [
  ...medusa.configs.recommended.map((config) =>
    config.files
      ? {
          ...config,
          ignores: [
            ...(config.ignores ?? []),
            "packages/*/tests/**",
            "starters/tests/**",
            "packages/b2b-dashboard/**",
          ],
        }
      : config,
  ),
  {
    ignores: [
      "!packages/*/tests/",
      "!packages/*/tests/**/*.test.ts",
      "!starters/tests/",
      "!starters/tests/**/*.test.ts",
    ],
  },
  {
    files: testFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { sourceType: "module" },
    },
    rules: languageRules,
  },
  // Registering the hooks plugin also defines exhaustive-deps for the inline
  // directives kept from upstream. Only the rules of hooks are enforced.
  {
    files: dashboardFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { sourceType: "module" },
    },
    plugins: { "react-hooks": reactHooks },
    rules: { ...languageRules, "react-hooks/rules-of-hooks": "error" },
  },
  // The upstream fork keeps directives for max-len and no-redeclare from the
  // Medusa monorepo configuration, which this workspace does not enable.
  {
    files: dashboardFiles,
    ignores: ["packages/b2b-dashboard/src/routes/b2b/**"],
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
];
