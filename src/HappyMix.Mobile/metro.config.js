const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const site = path.resolve(__dirname, '../HappyMix.Web/src');

// "@/…" is the site's source: the API client, the texts, the icons and a few rules without any page code.
config.watchFolders = [...(config.watchFolders ?? []), site];
config.resolver.resolveRequest = (context, name, platform) =>
  context.resolveRequest(context, name.startsWith('@/') ? path.join(site, name.slice(2)) : name, platform);

module.exports = config;
