// Prebuild plugin: puts the home's page (src/native/home/page/) into the app as Android assets, under places/, with the
// pictures of its 13 places. The pictures (116, about 45 MB, and 208 small stills, 8 MB) are not in the repo: they come from a
// folder on the computer that builds (homePictures.js).
// Without them the app is built with the page alone, on a plain sky; a signed build stops instead (tools/native-app/build-signed.mjs).
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');
const homePictures = require('./homePictures');

module.exports = function withPlaces(config) {
  return withDangerousMod(config, ['android', (c) => {
    const { dir, files, usable, missing } = homePictures();
    const out = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets', 'places');
    fs.rmSync(out, { recursive: true, force: true });
    fs.cpSync(path.join(c.modRequest.projectRoot, 'home', 'page'), out, { recursive: true });
    if (missing) console.warn(`withPlaces: the home's pictures: ${missing}${usable ? '' : '; building with the plain sky'}`);
    if (!usable) return c;
    for (const f of files) fs.copyFileSync(path.join(dir, f), path.join(out, f));
    console.log(`withPlaces: copied the home's page and ${files.length} pictures into assets/places`);
    return c;
  }]);
};
