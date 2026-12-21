'use strict';

const fs = require('node:fs');
const path = require('node:path');

const srcDir = path.resolve(__dirname, '..', 'dist');
const destDir = path.resolve(__dirname, 'dist');

if (!fs.existsSync(path.join(srcDir, 'index.html'))) {
  console.error('Root dist/index.html not found. Run `npm run build` in the repository root first.');
  process.exit(1);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.cpSync(srcDir, destDir, { recursive: true });
console.log(`Copied ${srcDir} -> ${destDir}`);
