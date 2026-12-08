// Prebuild plugin: puts Omar's "Places" home wallpaper (13 photo places drawn live in WebGL2; handed over 3 Dec) into
// the app as Android assets, under places/. The page and its 115 pictures (about 45 MB) are not in the repo: they are
// copied at build time from the wallpaper's own folder, which stays their single source (read and copied, never
// changed). If the folder is missing, the app is built without them and the home falls back to the stand-in sky.
//
// Folder: AVEN_PLACES_DIR, or the default below. What is copied: the published page (aven_home_places.html, as
// index.html) and every file in ../publish_files_v2.json, the same set the live artifact is built from.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');
const { patchPlaces } = require('./placesHome');

const DEFAULT_DIR = 'C:/Users/Omara/Documents/Projects/Aven/Development/home-wallpaper/home/places';

module.exports = function withPlaces(config) {
  return withDangerousMod(config, ['android', (c) => {
    const src = process.env.AVEN_PLACES_DIR || DEFAULT_DIR;
    const out = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', 'places');
    fs.rmSync(out, { recursive: true, force: true });
    const list = path.join(src, '..', 'publish_files_v2.json');
    if (!fs.existsSync(path.join(src, 'aven_home_places.html')) || !fs.existsSync(list)) {
      console.warn(`withPlaces: no Places wallpaper at ${src}; building with the stand-in sky only`);
      return c;
    }
    fs.mkdirSync(out, { recursive: true });
    // The page goes in with the home patch (placesHome.js: the number and the frost; inert until the app asks). If the page
    // has changed so the patch no longer fits, it goes in as it is and the build says so.
    const page = fs.readFileSync(path.join(src, 'aven_home_places.html'), 'utf8');
    let html = page;
    try { html = patchPlaces(page); } catch (e) { console.warn(`withPlaces: ${e.message}; copied without the number`); }
    fs.writeFileSync(path.join(out, 'index.html'), html);
    // Geist for the number the page draws (the same files the app embeds)
    const geist = path.join(c.modRequest.projectRoot, 'node_modules', '@expo-google-fonts', 'geist');
    fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
    for (const f of ['200ExtraLight', '400Regular', '500Medium']) {
      const from = path.join(geist, f, `Geist_${f}.ttf`);
      if (fs.existsSync(from)) fs.copyFileSync(from, path.join(out, 'fonts', `Geist_${f}.ttf`));
    }
    const files = JSON.parse(fs.readFileSync(list, 'utf8'));
    for (const [served, from] of Object.entries(files)) {
      const dest = path.join(out, served);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(path.join(src, typeof from === 'string' ? from : from.from), dest);
    }
    console.log(`withPlaces: copied the page and ${Object.keys(files).length} files into assets/places`);
    return c;
  }]);
};
