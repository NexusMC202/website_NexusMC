import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    name: "hosting-offline-fixture-import-boundary",
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    // One explicit test exception; test-like application filenames are not exemptions.
    ignores: ["tests/hosting-prototype.test.mjs"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          regex: String.raw`(^|/)hosting-prototype(\.(ts|js))?([?#].*)?$`,
          message: "Offline hosting fixture module is restricted to tests/hosting-prototype.test.mjs.",
        }],
      }],
      // Literal-only syntax checks. These are NOT a resolver for computed paths.
      "no-restricted-syntax": ["error",
        {
          selector: String.raw`ImportExpression[source.value=/(^|\/)hosting-prototype(\.(ts|js))?([?#].*)?$/]`,
          message: "Literal dynamic imports of the offline hosting fixture module are forbidden.",
        },
        {
          selector: String.raw`CallExpression[callee.name='require'][arguments.0.value=/(^|\/)hosting-prototype(\.(ts|js))?([?#].*)?$/]`,
          message: "Literal require of the offline hosting fixture module is forbidden.",
        },
        {
          selector: String.raw`CallExpression[callee.object.name='module'][callee.property.name='require'][arguments.0.value=/(^|\/)hosting-prototype(\.(ts|js))?([?#].*)?$/]`,
          message: "Literal module.require of the offline hosting fixture module is forbidden.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
