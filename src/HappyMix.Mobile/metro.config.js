const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const site = path.resolve(__dirname, '../HappyMix.Web/src');

// "@/…" is the site's source: the API client, the texts, the icons and a few rules without any page code.
config.watchFolders = [...(config.watchFolders ?? []), site];
config.resolver.resolveRequest = (context, name, platform) => {
  if (name.startsWith('@/')) return context.resolveRequest(context, path.join(site, name.slice(2)), platform);
  // Packages, also those that pictures of the site need, are the app's own.
  const own = context.originModulePath.startsWith(site) && !name.startsWith('.') && !path.isAbsolute(name);
  return context.resolveRequest(
    own ? { ...context, originModulePath: path.join(__dirname, 'package.json') } : context,
    name,
    platform,
  );
};

module.exports = config;
