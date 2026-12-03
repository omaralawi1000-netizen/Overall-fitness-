// The app shares plain TypeScript with the rest of the repo (src/motion, src/engine; src/coach in stage 3).
// Metro only sees this folder by default, so the shared folders are added here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = ['../motion', '../engine'].map((f) => path.resolve(__dirname, f));
module.exports = config;
