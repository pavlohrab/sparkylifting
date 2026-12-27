// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/plugins/withWearOs.ts
// Copyright and license: see LICENSE. Changes: only the signing, with our own names.
import { type ConfigPlugin, withAppBuildGradle } from "expo/config-plugins";

// scripts/release.sh sets the variables. Without them a release APK is not signed.
const SIGNING = `
if (System.getenv('SPARKYLIFTING_STORE_FILE')) {
    android.signingConfigs {
        release {
            storeFile file(System.getenv('SPARKYLIFTING_STORE_FILE'))
            storePassword System.getenv('SPARKYLIFTING_STORE_PASSWORD')
            keyAlias 'sparkylifting'
            keyPassword System.getenv('SPARKYLIFTING_STORE_PASSWORD')
        }
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.release
} else {
    android.buildTypes.release.signingConfig = null
}
`;

const withReleaseSigning: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(SIGNING)) {
      config.modResults.contents += SIGNING;
    }
    return config;
  });

export default withReleaseSigning;
