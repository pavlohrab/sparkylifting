const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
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
