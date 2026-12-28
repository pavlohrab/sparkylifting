const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
  {
    // The JavaScript engine of the app (Hermes) doesn't have these, and Node does, so the tests
    // pass and the app crashes.
    files: ["src/**", "App.tsx", "index.js"],
    rules: {
      "no-restricted-properties": [
        "error",
        { property: "toSorted", message: "Hermes has no toSorted. Sort a copy: [...list].sort()." },
        { object: "Promise", property: "withResolvers", message: "Hermes doesn't have it." },
        { object: "Array", property: "fromAsync", message: "Hermes doesn't have it." },
      ],
    },
  },
  {
    // A test loads a module late when it imports a file that a script generates.
    files: ["__tests__/**"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Copied files keep their import lines one by one, so that
    // scripts/compare-sparkyfitness.sh can compare them with the source.
    files: ["src/sparkyfitness/**"],
    rules: { "import/no-duplicates": "off" },
  },
]);
