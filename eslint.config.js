const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
  {
    // Copied files keep their import lines one by one, so that
    // scripts/compare-sparkyfitness.sh can compare them with the source.
    files: ["src/sparkyfitness/**"],
    rules: { "import/no-duplicates": "off" },
  },
]);
