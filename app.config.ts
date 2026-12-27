import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "SparkyLifting",
  slug: "sparkylifting",
  platforms: ["android"],
  android: {
    package: "app.sparkylifting",
    allowBackup: false,
    // Expo's template asks for these.
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
  },
  plugins: [
    [
      "expo-build-properties",
      {
        android: {
          minSdkVersion: 28,
          // R8 removes the Android code that nobody calls. The libraries bring their own rules for
          // what it must keep.
          enableMinifyInReleaseBuilds: true,
          // Unused pictures and texts are at most 2 MB, and Android finds ours only by name.
          enableShrinkResourcesInReleaseBuilds: false,
        },
      },
    ],
    "./plugins/withNetworkSecurityConfig",
    "./plugins/withReleaseSigning",
  ],
  experiments: { reactCompiler: true },
};

export default config;
