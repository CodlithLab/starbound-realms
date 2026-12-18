#!/usr/bin/env node
// Verifies tree-shaking (#394): importing a single client's compiled module
// must not pull in the other clients' modules. Since each client only
// imports `client.js`/`errors.js` (never a sibling client), this walks the
// static `import` graph from dist output and compares closure sizes.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');

function closureSize(entry, seen = new Set()) {
  const path = resolve(distDir, entry);
  if (seen.has(path)) return 0;
  seen.add(path);
  const src = readFileSync(path, 'utf8');
  let size = src.length;
  for (const m of src.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)) {
    size += closureSize(m[1], seen);
  }
  return size;
}

const fullSdk = closureSize('index.js');
const singleClient = closureSize('galaxy.js');

console.log(`Full SDK import closure: ${fullSdk} bytes; GalaxyClient-only closure: ${singleClient} bytes.`);
if (singleClient >= fullSdk) {
  console.error('Importing a single client pulled in as much code as the full SDK — tree-shaking is broken.');
  process.exit(1);
}
console.log(`OK: single-client import is ${(100 - (singleClient / fullSdk) * 100).toFixed(0)}% smaller than the full SDK.`);
