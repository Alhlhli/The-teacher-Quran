'use strict';
// Single Source of Truth for asset cache-busting hashes in index.html and sw.js.
// Usage:
//   node tools/sync-versions.cjs          -> updates index.html and sw.js
//   node tools/sync-versions.cjs --check  -> verifies hashes without modifying files
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const checkOnly = process.argv.includes('--check');

function fileHash(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex').slice(0, 8);
}

const htmlPath = path.join(root, 'index.html');
const swPath = path.join(root, 'sw.js');

const origHtml = fs.readFileSync(htmlPath, 'utf8');
const origSw = fs.readFileSync(swPath, 'utf8');

const updatedAssets = [];
const nextHtml = origHtml.replace(
  /(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"?#]+)\?v=([^"]+)(")/gi,
  (full, prefix, relPath, oldVer, suffix) => {
    if (/^https?:\/\//i.test(relPath)) return full;
    const h = fileHash(relPath);
    if (!h) throw new Error(`Missing asset referenced in index.html: ${relPath}`);
    if (h !== oldVer) updatedAssets.push(`${relPath}: ${oldVer} -> ${h}`);
    return `${prefix}${relPath}?v=${h}${suffix}`;
  }
);

// Derive unified shell/runtime cache version from index.html + dynamic tasmi modules.
const swHash = crypto.createHash('sha256')
  .update(nextHtml)
  .update(fs.readFileSync(path.join(root, 'js/tasmi-v4.js')))
  .update(fs.readFileSync(path.join(root, 'js/tasmi-feedback.js')))
  .update(fs.readFileSync(path.join(root, 'vendor/tilawa/runtime/session.js')))
  .update(fs.readFileSync(path.join(root, 'vendor/tilawa/engine/tracker.js')))
  .update(fs.readFileSync(path.join(root, 'vendor/tilawa/engine/local.js')))
  .digest('hex')
  .slice(0, 8);

const nextSw = origSw
  .replace(/const SHELL = 'quran-shell-[^']+';/, `const SHELL = 'quran-shell-${swHash}';`)
  .replace(/const RUNTIME = 'quran-runtime-[^']+';/, `const RUNTIME = 'quran-runtime-${swHash}';`);

if (checkOnly) {
  if (nextHtml !== origHtml || nextSw !== origSw) {
    console.error('Version mismatch detected. Run: node tools/sync-versions.cjs');
    if (updatedAssets.length) console.error('Outdated assets:\n  ' + updatedAssets.join('\n  '));
    process.exit(1);
  }
  console.log(`All asset hashes in index.html and sw.js are in sync (${swHash}).`);
  process.exit(0);
}

if (nextHtml !== origHtml) fs.writeFileSync(htmlPath, nextHtml);
if (nextSw !== origSw) fs.writeFileSync(swPath, nextSw);
console.log(`Synced ${updatedAssets.length} asset hashes in index.html and updated sw.js cache to ${swHash}.`);
