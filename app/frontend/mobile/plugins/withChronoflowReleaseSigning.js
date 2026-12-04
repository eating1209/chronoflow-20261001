const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const marker = '// ChronoFlow upload signing';

module.exports = function withChronoflowReleaseSigning(config) {
  config = withAndroidManifest(config, mod => {
    const manifest = mod.modResults.manifest;
    const app = manifest.application?.[0];
    if (process.env.CHRONOFLOW_STORE_BUILD !== '1') {
      if (app) {
        delete app.$['android:allowBackup'];
        delete app.$['android:usesCleartextTraffic'];
      }
      return mod;
    }

    if (app) app.$['android:allowBackup'] = 'false';
    if (app) app.$['android:usesCleartextTraffic'] = 'false';

    const unnecessaryPermissions = new Set([
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ]);
    for (const permissionKey of ['uses-permission', 'uses-permission-sdk-23']) {
      manifest[permissionKey] = (manifest[permissionKey] || []).filter(permission =>
        !unnecessaryPermissions.has(permission.$?.['android:name'])
      );
    }
    return mod;
  });

  return withAppBuildGradle(config, mod => {
    if (mod.modResults.contents.includes(marker)) return mod;

    mod.modResults.contents += `

${marker}
def chronoflowStoreFile = System.getenv("CHRONOFLOW_ANDROID_KEYSTORE")
def chronoflowStorePassword = System.getenv("CHRONOFLOW_ANDROID_KEYSTORE_PASSWORD")
def chronoflowKeyAlias = System.getenv("CHRONOFLOW_ANDROID_KEY_ALIAS")
def chronoflowKeyPassword = System.getenv("CHRONOFLOW_ANDROID_KEY_PASSWORD")
def chronoflowSigningReady = chronoflowStoreFile && chronoflowStorePassword && chronoflowKeyAlias && chronoflowKeyPassword

android {
    signingConfigs {
        chronoflowUpload {
            if (chronoflowSigningReady) {
                storeFile file(chronoflowStoreFile)
                storePassword chronoflowStorePassword
                keyAlias chronoflowKeyAlias
                keyPassword chronoflowKeyPassword
            }
        }
    }
    buildTypes {
        release {
            signingConfig chronoflowSigningReady ? signingConfigs.chronoflowUpload : null
        }
    }
}

gradle.taskGraph.whenReady { taskGraph ->
    def packagesRelease = taskGraph.allTasks.any { task ->
        task.name == "assembleRelease" || task.name == "bundleRelease" || task.name.startsWith("packageRelease")
    }
    if (packagesRelease && !chronoflowSigningReady) {
        throw new GradleException("Set CHRONOFLOW_ANDROID_KEYSTORE and its password/alias variables before building a Tencent upload package.")
    }
}
`;

    return mod;
  });
};
