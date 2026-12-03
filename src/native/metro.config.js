// The app shares plain TypeScript with the rest of the repo: src/motion, src/engine, src/coach (the Coach's brain) and
// src/food (the food totals the Coach's fact sheet adds up).
// Metro only sees this folder by default, so the shared folders are added here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = ['../motion', '../engine', '../coach', '../food'].map((f) => path.resolve(__dirname, f));
module.exports = config;
