/**
 * Verifies that every /assets/... and /portraits/... path referenced in src/
 * or index.html resolves to a real file inside public/.
 *
 * Prevents silent 404s and broken portraits when units, buildings, or commanders
 * are added or renamed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const INDEX_HTML = path.join(ROOT_DIR, 'index.html');

const IGNORED_DIRS = new Set(['node_modules', 'dist', '__tests__']);
const TARGET_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.html', '.css']);

export const ASSET_PATH_PATTERN = /['"`](\/(?:assets|portraits)\/[^'"`\s?#$)]+)['"`]/g;

export function collectFiles(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!IGNORED_DIRS.has(entry.name)) collectFiles(full, out);
        } else if (TARGET_EXTENSIONS.has(path.extname(entry.name)) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

/** Extracts static /assets/* and /portraits/* paths from source text, ignoring comments. */
export function extractAssetPaths(source) {
    let inBlock = false;
    const refs = new Set();
    for (const raw of source.split(/\r?\n/)) {
        let line = raw;
        if (inBlock) {
            const end = line.indexOf('*/');
            if (end === -1) continue;
            line = line.slice(end + 2);
            inBlock = false;
        }
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue;
        const start = line.indexOf('/*');
        if (start !== -1 && line.indexOf('*/', start + 2) === -1) {
            line = line.slice(0, start);
            inBlock = true;
        }
        ASSET_PATH_PATTERN.lastIndex = 0;
        let match;
        while ((match = ASSET_PATH_PATTERN.exec(line)) !== null) {
            refs.add(match[1]);
        }
    }
    return [...refs];
}

export function findMissingAssets(srcDir = SRC_DIR, publicDir = PUBLIC_DIR, extraFiles = [INDEX_HTML]) {
    const files = [...collectFiles(srcDir)];
    for (const extra of extraFiles) {
        if (fs.existsSync(extra)) files.push(extra);
    }

    const totalRefs = new Set();
    const missing = [];
    for (const file of files) {
        const refs = extractAssetPaths(fs.readFileSync(file, 'utf8'));
        const relFile = path.relative(ROOT_DIR, file).replace(/\\/g, '/');
        for (const assetPath of refs) {
            totalRefs.add(assetPath);
            const diskPath = path.join(publicDir, assetPath.replace(/^\/+/, ''));
            if (!fs.existsSync(diskPath)) {
                missing.push({ file: relFile, assetPath });
            }
        }
    }
    missing.sort((a, b) => a.file.localeCompare(b.file) || a.assetPath.localeCompare(b.assetPath));
    return { totalUniqueRefs: totalRefs.size, missing };
}

function main() {
    const { totalUniqueRefs, missing } = findMissingAssets();
    if (missing.length > 0) {
        console.error(`[assets] FAIL: ${missing.length} missing asset reference(s) found:`);
        for (const m of missing) {
            console.error(`  - ${m.file}: ${m.assetPath}`);
        }
        process.exit(1);
    }
    console.log(`[assets] PASS: all ${totalUniqueRefs} referenced asset path(s) exist under public/.`);
}

const isDirect = typeof process.argv[1] === 'string'
    && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirect) main();
