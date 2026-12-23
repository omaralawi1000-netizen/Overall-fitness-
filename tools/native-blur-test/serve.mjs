// Serves web/ on http://localhost:8791 for the phone (reached over USB with `adb reverse`). Run by run.bat.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const page = new URL('./web/index.html', import.meta.url);
createServer(async (req, res) => {
  if (req.url !== '/' && req.url !== '/index.html') { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(await readFile(page));
}).listen(8791, () => console.log('Web twin on http://localhost:8791 (keep this window open)'));
