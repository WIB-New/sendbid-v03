// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");
const path = require('path');
const { FileStore } = require('metro-cache');

const config = getDefaultConfig(__dirname);

// Use a stable on-disk store (shared across web/android)
const root = process.env.METRO_CACHE_ROOT || path.join(__dirname, '.metro-cache');
config.cacheStores = [
  new FileStore({ root: path.join(root, 'cache') }),
];


// // Exclude unnecessary directories from file watching
// config.watchFolders = [__dirname];
// config.resolver.blacklistRE = /(.*)\/(__tests__|android|ios|build|dist|.git|node_modules\/.*\/android|node_modules\/.*\/ios|node_modules\/.*\/windows|node_modules\/.*\/macos)(\/.*)?$/;

// // Alternative: use a more aggressive exclusion pattern
// config.resolver.blacklistRE = /node_modules\/.*\/(android|ios|windows|macos|__tests__|\.git|.*\.android\.js|.*\.ios\.js)$/;

// Reduce the number of workers to decrease resource usage
config.maxWorkers = 2;

// Some deps ship a "browser" field object-map that Metro does not apply, so their
// Node entry (with Node-only imports) ends up in the web bundle and crashes:
// - axios 1.15: index.js -> lib/adapters/http.js -> follow-redirects
// - qrcode (via react-native-qrcode-svg): lib/index.js -> server.js -> pngjs -> stream/util
// Force the prebundled/browser-safe builds for every platform.
const WEB_SAFE_ALIASES = {
  axios: "axios/dist/browser/axios.cjs",
  qrcode: "qrcode/lib/browser.js",
};
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const alias = WEB_SAFE_ALIASES[moduleName];
  if (alias) {
    return context.resolveRequest(context, alias, platform);
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
