import { type ConfigPlugin, withAndroidManifest } from "expo/config-plugins";

const NAME = "android.permission.SCHEDULE_EXACT_ALARM";

/**
 * Android 12 has no USE_EXACT_ALARM, so there the person allows the exact alarm. Expo's list of
 * permissions can't say up to which Android one counts.
 */
const withExactAlarm: ConfigPlugin = (config) =>
  withAndroidManifest(config, (config) => {
    const { manifest } = config.modResults;
    manifest["uses-permission"] = [
      ...(manifest["uses-permission"] ?? []).filter((one) => one.$["android:name"] !== NAME),
      { $: { "android:name": NAME, "android:maxSdkVersion": "32" } as { "android:name": string } },
    ];
    return config;
  });

export default withExactAlarm;
