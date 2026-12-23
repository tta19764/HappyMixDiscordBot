const { existsSync } = require('node:fs');

// Firebase's file for the Android app. Without it the app works, but can't get notifications.
const firebase = './google-services.json';

module.exports = ({ config }) => ({
  ...config,
  android: { ...config.android, ...(existsSync(`${__dirname}/${firebase}`) ? { googleServicesFile: firebase } : {}) },
});
