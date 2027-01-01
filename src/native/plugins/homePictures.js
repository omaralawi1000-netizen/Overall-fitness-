// The pictures of Home's 13 places, on the computer that builds: AVEN_PLACES_DIR, or the folder on Omar's PC. They are not in
// the repo (shared folder, aven2/home-app-pictures-2026-12-23). `missing` says in words what is wrong, and is empty when they are all there.
const fs = require('fs');

const DEFAULT_DIR = 'C:/Users/Omara/Documents/Projects/Aven/Development/home-pictures';
/** 116 pictures and 208 small stills */
const ALL = 324;

module.exports = function homePictures() {
  const dir = process.env.AVEN_PLACES_DIR || DEFAULT_DIR;
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(jpg|png|webp)$/.test(f)) : [];
  // the cloud bank of the flight came with this page: a folder without it is an older set, which the page can't use
  const usable = files.includes('banks.jpg');
  const missing = !files.length ? `there are none in ${dir}` : !usable ? `${dir} holds an older set` : files.length < ALL ? `${dir} holds ${files.length} of the ${ALL}` : '';
  return { dir, files, usable, missing };
};
