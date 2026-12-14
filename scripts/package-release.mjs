import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');
const ZIP_NAME = 'forge-sort-merge-release.zip';
const ZIP_PATH = path.join(RELEASE_DIR, ZIP_NAME);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB platform limit
const MAX_FILES = 200;

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('❌ dist/ directory not found. Run `npm run build` first.');
  process.exit(1);
}

const indexHtmlPath = path.join(DIST_DIR, 'index.html');
if (!fs.existsSync(indexHtmlPath)) {
  console.error('❌ dist/index.html missing!');
  process.exit(1);
}

const html = fs.readFileSync(indexHtmlPath, 'utf8');
if (html.includes('src="/assets/') || html.includes('href="/assets/')) {
  console.error('❌ dist/index.html contains absolute /assets/ paths! Ensure vite base is "./".');
  process.exit(1);
}

const files = walkFiles(DIST_DIR);
const totalBytes = files.reduce((sum, f) => sum + fs.statSync(f).size, 0);

if (files.length >= MAX_FILES) {
  console.error(`❌ Too many files in dist/: ${files.length} (limit < ${MAX_FILES})`);
  process.exit(1);
}
if (totalBytes >= MAX_BYTES) {
  console.error(
    `❌ dist/ exceeds size limit: ${(totalBytes / 1024 / 1024).toFixed(2)} MB (limit < 5 MB)`
  );
  process.exit(1);
}

fs.mkdirSync(RELEASE_DIR, { recursive: true });
if (fs.existsSync(ZIP_PATH)) {
  fs.unlinkSync(ZIP_PATH);
}

// Package dist/ contents so index.html sits directly at the root of the .zip archive
execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: DIST_DIR });

const zipBytes = fs.statSync(ZIP_PATH).size;
console.log('✅ Release package verified & created!');
console.log(`   dist/ files: ${files.length} / ${MAX_FILES}`);
console.log(`   dist/ size:  ${(totalBytes / 1024 / 1024).toFixed(2)} MB (< 5 MB)`);
console.log(`   zip archive: ${ZIP_PATH} (${(zipBytes / 1024).toFixed(1)} KB)`);
