// Prebuild plugin: puts the home's page (src/native/home/page/) into the app as Android assets, under places/, with the
// pictures of its 13 places. The pictures (116, about 45 MB, and 208 small stills, 8 MB) are not in the repo: they come from a
// folder on the computer that builds, AVEN_PLACES_DIR or the default below (the same ones are in the shared folder,
// aven2/home-app-pictures-2026-12-23).
// Without them the app is built with the page alone, which then says the same on a plain sky.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const DEFAULT_DIR = 'C:/Users/Omara/Documents/Projects/Aven/Development/home-pictures';

module.exports = function withPlaces(config) {
  return withDangerousMod(config, ['android', (c) => {
    const pictures = process.env.AVEN_PLACES_DIR || DEFAULT_DIR;
    const out = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', 'places');
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(path.join(c.modRequest.projectRoot, 'home', 'page'), out, { recursive: true });
    const files = fs.existsSync(pictures) ? fs.readdirSync(pictures).filter((f) => /\.(jpg|png|webp)$/.test(f)) : [];
    // the cloud bank of the flight came with this page: a folder without it is an older set, which the page can't use
    if (!files.includes('banks.jpg')) { console.warn(`withPlaces: no pictures for the home at ${pictures}; building with the plain sky`); return c; }
    for (const f of files) fs.copyFileSync(path.join(pictures, f), path.join(out, f));
    console.log(`withPlaces: copied the home's page and ${files.length} pictures into assets/places`);
    return c;
  }]);
};
