import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "SparkyLifting",
  slug: "sparkylifting",
  platforms: ["android"],
  android: {
    package: "app.sparkylifting",
    allowBackup: false,
  },
  plugins: [
    [
      "expo-build-properties",
      {
        android: {
          minSdkVersion: 28,
          // Expo turns R8 on, and we have no rules yet for the code that it must keep.
          enableMinifyInReleaseBuilds: false,
        },
      },
    ],
    "./plugins/withNetworkSecurityConfig",
    "./plugins/withReleaseSigning",
  ],
  experiments: { reactCompiler: true },
};

export default config;
