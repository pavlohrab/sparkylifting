// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/plugins/withNetworkSecurityConfig.ts
// Copyright and license: see LICENSE. Changes: one template for all build types.
import { type ConfigPlugin, withAndroidManifest, withDangerousMod } from "expo/config-plugins";
import fs from "fs";
import path from "path";

// Trusts certificates that the user installed, for a server at home. Only debug builds
// may use http, which they need to load the app from Metro.
const securityConfig = (cleartext: boolean) => `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="${cleartext}">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </base-config>
</network-security-config>
`;

const withNetworkSecurityConfig: ConfigPlugin = (config) => {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      for (const buildType of ["main", "debug", "debugOptimized"]) {
        const dir = path.join(
          config.modRequest.platformProjectRoot,
          `app/src/${buildType}/res/xml`,
        );
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(
          path.join(dir, "network_security_config.xml"),
          securityConfig(buildType !== "main"),
        );
      }
      return config;
    },
  ]);

  return withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application?.[0];
    if (app) app.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return config;
  });
};

export default withNetworkSecurityConfig;
