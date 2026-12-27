const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
// The shared code is outside this folder. This app has its own node_modules, because Expo needs an exact React version.
config.watchFolders = [path.resolve(__dirname, '../../packages/shared')];
module.exports = config;
