// The app shares plain TypeScript with the rest of the repo: src/motion, src/engine, src/coach (the Coach's brain),
// src/food (the food totals the Coach's fact sheet adds up) and src/home (the home's numbers and brief, shared with the Coach)
// and src/contracts (the formats the native workout core and the engine share), src/progress and src/health (the numbers
// behind strength, goals, the weekly review, sleep and recovery). The builds copy the same folders (build-signed.mjs and
// run.bat, phone-build.yml's paths); tests/repo/native-rules.test.ts fails when one of them is missing.
// Metro only sees this folder by default, so the shared folders are added here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = ['../motion', '../engine', '../coach', '../food', '../home', '../progress', '../health', '../contracts'].map((f) => path.resolve(__dirname, f));
module.exports = config;
