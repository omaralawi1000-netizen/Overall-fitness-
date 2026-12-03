// The app shares plain TypeScript with the rest of the repo (src/motion now; src/engine and src/coach in stage 2).
// Metro only sees this folder by default, so the shared folders are added here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../motion')];
module.exports = config;
