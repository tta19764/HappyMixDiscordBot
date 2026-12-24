const { existsSync } = require('node:fs');

// Firebase's file for the Android app. Without it the app works, but can't get notifications.
const firebase = './google-services.json';

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    versionCode: Number(process.env.APP_VERSION_CODE) || config.android.versionCode,
    ...(existsSync(`${__dirname}/${firebase}`) ? { googleServicesFile: firebase } : {}),
  },
});
