// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/plugins/withExactAlarmModule.ts
// Copyright and license: see LICENSE. Changes: our package name, and the two files are copied by name.
import { type ConfigPlugin, withDangerousMod, withMainApplication } from "expo/config-plugins";
import fs from "fs";
import path from "path";

// Puts the native module ExactAlarm into the app, for services/restAlarm.ts.
const PACKAGE = "app.sparkylifting.exactalarm";
const IMPORT_LINE = `import ${PACKAGE}.ExactAlarmPackage`;
const ADD_LINE = "add(ExactAlarmPackage())";
const FILES = ["ExactAlarmModule.kt", "ExactAlarmPackage.kt"];

const withExactAlarm: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      const { projectRoot, platformProjectRoot } = config.modRequest;
      const from = path.join(projectRoot, "plugins/exact-alarm");
      const to = path.join(platformProjectRoot, "app/src/main/java", ...PACKAGE.split("."));
      fs.mkdirSync(to, { recursive: true });
      for (const file of FILES) fs.copyFileSync(path.join(from, file), path.join(to, file));
      return config;
    },
  ]);

  return withMainApplication(config, (config) => {
    let src = config.modResults.contents;
    if (!src.includes(IMPORT_LINE)) {
      src = src.replace(/(?:^import [^\n]+\n)+/m, (imports) => `${imports}${IMPORT_LINE}\n`);
    }
    if (!src.includes(ADD_LINE)) {
      src = src.replace(
        /PackageList\(this\)\.packages\.apply\s*\{\s*\n/,
        (start) => `${start}          ${ADD_LINE}\n`,
      );
    }
    if (!src.includes(IMPORT_LINE) || !src.includes(ADD_LINE)) {
      throw new Error("withExactAlarm: found no place for the package in MainApplication.");
    }
    config.modResults.contents = src;
    return config;
  });
};

export default withExactAlarm;
