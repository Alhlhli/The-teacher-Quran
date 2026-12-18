'use strict';
// Node 22+. Loopback only. No uploads or directory listings.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { gzipSync } = require('node:zlib');
const root = path.resolve(__dirname, '..');
const maherRelease = require('../js/maher-qud.js');
const fixedTrack = require('../js/teaching-sources.js').abdulbari_003;
const groups = require('../js/midad.js');
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript',
  '.css':'text/css', '.webmanifest':'application/manifest+json', '.woff2':'font/woff2',
  '.ttf':'font/ttf', '.mp3':'audio/mpeg', '.png':'image/png', '.ico':'image/x-icon', '.svg':'image/svg+xml'
};
const lists = new Map();
const compressed = new Map();

// Only signed audio paths from the known collections are accepted.
async function playlist(folder) {
  const id = groups[folder];
  const entry = lists.get(folder);
  if (entry?.until > Date.now()) return entry.task;
  const task = (async () => {
    const resp = await fetch('https://midad.com/collection-resources/' + id,
      {redirect:'error',signal:AbortSignal.timeout(15000)});
    if (!resp.ok) throw new Error('Midad ' + resp.status);
    const files = new Map();
    for (const row of await resp.json()) {
      if (!row.path) continue;
      const url = new URL(row.path);
      const match = url.pathname.match(/^\/media\.midad\.com\/resources\/ar\/recitations\/\d+\/(\d+)\/(?:32\/)?(\d{3})(?:[-_][\w-]*)?\.mp3$/);
      if (url.origin === 'https://fra1.digitaloceanspaces.com' && match && Number(match[1]) === id) {
        files.set(match[2],url);
      }
    }
    if (!files.size) throw new Error('No matching Midad tracks');
    return files;
  })();
  lists.set(folder,{task,until:Date.now()+3600000});
  try { return await task; } catch(e) { lists.delete(folder); throw e; }
}

async function audio(req,res,folder,number) {
  if (folder && (!Object.hasOwn(groups,folder) || Number(number)<1 || Number(number)>114)) return res.writeHead(404).end();
  const headers = {};
  if (req.headers.range) {
    if (!/^bytes=\d*-\d*$/.test(req.headers.range)) return res.writeHead(416).end();
    headers.Range = req.headers.range;
  }
  const abort = new AbortController();
  res.once('close',()=>abort.abort());
  for (let i=0; i<2; i++) {
    const url = folder ? (await playlist(folder)).get(number) : fixedTrack.url;
    if (!url) return res.writeHead(404).end();
    const upstream = await fetch(url,{method:req.method,redirect:'error',headers,signal:abort.signal});
    if (folder && upstream.status===403 && !i) {
      await upstream.body?.cancel();
      lists.delete(folder);
      continue;
    }
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return res.writeHead(upstream.status).end();
    }
    for (const key of ['content-length','accept-ranges','content-range','etag','last-modified']) {
      if (upstream.headers.has(key)) res.setHeader(key,upstream.headers.get(key));
    }
    res.writeHead(upstream.status,{'Content-Type':'audio/mpeg','Cache-Control':'private, max-age=3600'});
    if (!upstream.body) return res.end();
    return pipeline(Readable.fromWeb(upstream.body),res);
  }
}

// Only expose the public, origin-bound browser key. Never serve .env.development.local.
function webKey() {
  let value = process.env.QURANLAB_KEY;
  if (!value) {
    try {
      value = require('node:util').parseEnv(fs.readFileSync(path.join(root,'.env.development.local'),'utf8')).QURANLAB_KEY;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return /^qlk_v1_[A-Za-z0-9._~-]+$/.test(value || '') ? value : '';
}

function createServer({onRequest, measure}={}) {
  const quranLabKey = webKey();
  const htmlHead = '<head><meta name="quran-audio" content="local">' +
    (quranLabKey ? '<meta name="quranlab-web-key" content="'+quranLabKey+'">' : '') +
    (measure ? '<script src="js/measure.js"></script>' : '');
  return http.createServer(async (req,res) => {
    try {
      if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(req.headers.host||'')) return res.writeHead(403).end();
      if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end();
      res.setHeader('X-Content-Type-Options','nosniff');
      const url = new URL(req.url,'http://localhost');
      const name = url.pathname.slice(1) || 'index.html';
      if (name === 'api/maher-qud') {
        // Loopback-only, same-origin install from the official release, never mirrored on Pages.
        if (req.headers['sec-fetch-site'] !== 'same-origin') return res.writeHead(403).end();
        const upstream = await fetch(maherRelease, {signal: AbortSignal.timeout(14000)});
        if (!upstream.ok) return res.writeHead(502).end();
        res.writeHead(200, {'Content-Type':'application/zip', 'Cache-Control':'no-store'});
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
      if (name===fixedTrack.proxy) return await audio(req,res);
      const track = name.match(/^api\/midad\/([a-z]+)\/(\d{3})\.mp3$/);
      if (track) return await audio(req,res,track[1],track[2]);
      if (measure && name==='test-result') {
        measure(url.searchParams);
        return res.writeHead(204).end();
      }
      if (measure && name==='js/measure.js') {
        res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
        return res.end(fs.readFileSync(path.join(root,'tests/measure.js')));
      }
      if (!/^(?:(?:js|vendor\/tilawa|icons|sound|Assets|qcf4|tafsir)\/[\w./-]+|[\w.-]+)$/.test(name) ||
          name.includes('..') || !types[path.extname(name)]) return res.writeHead(404).end();
      const file = path.resolve(root,name);
      const stat = await fs.promises.stat(file).catch(()=>null);
      if (!file.startsWith(root+path.sep) || !stat?.isFile()) return res.writeHead(404).end();
      onRequest?.(name);
      const ext = path.extname(name);
      res.setHeader('Content-Type',types[ext]);
      res.setHeader('Cache-Control',url.searchParams.has('v') || /^qcf4\/\d+-/.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache');
      if (ext === '.mp3' && req.headers.range) {
        const m = req.headers.range.match(/^bytes=(\d+)-(\d*)$/);
        const start = Number(m?.[1]);
        const end = Math.min(m?.[2] ? Number(m[2]) : stat.size-1,stat.size-1);
        if (!m || start>end) return res.writeHead(416,{'Content-Range':'bytes */'+stat.size}).end();
        res.writeHead(206,{'Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+stat.size,'Accept-Ranges':'bytes'});
        if (req.method==='HEAD') return res.end();
        return await pipeline(fs.createReadStream(file,{start,end}),res);
      }
      if (['.html','.css','.js','.mjs','.webmanifest'].includes(ext)) {
        const zip = /\bgzip\b/.test(req.headers['accept-encoding']||'');
        res.setHeader('Vary','Accept-Encoding');
        if (zip) res.setHeader('Content-Encoding','gzip');
        let data = zip && name !== 'index.html' && compressed.get(file);
        if (!data || data.time!==stat.mtimeMs) {
          let body = await fs.promises.readFile(file);
          if (name==='index.html') {
            body=Buffer.from(body.toString().replace('<head>',htmlHead));
          }
          data = {time:stat.mtimeMs,body:zip?gzipSync(body,{level:4}):body};
          if (zip && name !== 'index.html') compressed.set(file,data);
        }
        res.setHeader('Content-Length',data.body.length);
        return res.end(req.method==='HEAD'?undefined:data.body);
      }
      res.setHeader('Content-Length',stat.size);
      if (req.method==='HEAD') return res.end();
      await pipeline(fs.createReadStream(file),res);
    } catch (error) {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
}
module.exports = {createServer, playlist};
if (require.main === module) {
  const port = Number(process.argv[2]||3101);
  const server = createServer();
  const url = 'http://localhost:' + port + '/';
  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Port is in use. If Quran is already running, open ' + url : error.message);
    process.exitCode = 1;
  });
  server.listen(port,'127.0.0.1',()=>{
    console.log(url);
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      const browser = require('node:child_process').spawn('explorer.exe',[url],{windowsHide:true,detached:true,stdio:'ignore'});
      browser.on('error',() => console.log('Open ' + url + ' in Chrome or Edge.'));
      browser.unref();
    }
  });
}
