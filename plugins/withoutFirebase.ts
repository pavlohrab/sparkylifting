import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withAppBuildGradle,
} from "expo/config-plugins";

// expo-notifications brings Firebase for messages from a server, and expo-application asks the
// Play Store where the app came from. Our notification comes from the phone, so we need neither.
// app.config.ts tells R8 which of their classes are missing.
const EXCLUDES = `
configurations.configureEach {
    exclude group: 'com.google.firebase'
    exclude group: 'com.android.installreferrer'
}
`;

/** Has to stand before expo-notifications in app.config.ts, because the last plugin runs first. */
const withoutFirebase: ConfigPlugin = (config) => {
  config = withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(EXCLUDES)) {
      config.modResults.contents += EXCLUDES;
    }
    return config;
  });

  return withAndroidManifest(config, (config) => {
    const { manifest } = AndroidConfig.Manifest.ensureToolsAvailable(config.modResults);
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    // The library's service for these messages extends a class of Firebase.
    const name = "expo.modules.notifications.service.ExpoFirebaseMessagingService";
    app.service = [
      ...(app.service ?? []).filter((service) => service.$["android:name"] !== name),
      { $: { "android:name": name, "tools:node": "remove" } as { "android:name": string } },
    ];
    app["meta-data"] = app["meta-data"]?.filter(
      (data) => !data.$["android:name"].startsWith("com.google.firebase."),
    );
    config.modResults.manifest = manifest;
    return config;
  });
};

export default withoutFirebase;
