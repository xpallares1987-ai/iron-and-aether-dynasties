/**
 * Ratchet gate for raw HTML sinks (CWE-79).
 *
 * The codebase still renders a lot of UI through innerHTML templates, so a
 * zero-sink rule is not realistic yet. Instead, every file has a recorded
 * budget in scripts/innerhtml-baseline.json: the gate fails when a file gains
 * sinks or a new file introduces one. Removing sinks is always allowed; run
 * `node scripts/check-innerhtml.mjs --update` afterwards to lock in the lower
 * budget.
 *
 * Any interpolated value that can come from outside the build (imported maps,
 * replays, network packets, localStorage) must go through escapeHtml() /
 * safeColor() from src/network/sanitize.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const BASELINE_PATH = path.join(ROOT_DIR, 'scripts', 'innerhtml-baseline.json');

const IGNORED_DIRS = new Set(['node_modules', 'dist', '__tests__']);
const TARGET_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);

export const SINK_PATTERNS = [
    /\.innerHTML\s*\+?=(?!=)/g,
    /\.outerHTML\s*\+?=(?!=)/g,
    /\.insertAdjacentHTML\s*\(/g,
    /\bdocument\.write(?:ln)?\s*\(/g,
];

export function collectSourceFiles(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!IGNORED_DIRS.has(entry.name)) collectSourceFiles(full, out);
        } else if (TARGET_EXTENSIONS.has(path.extname(entry.name)) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

/** Counts sinks in source text, ignoring whole-line and block comments. */
export function countSinks(source) {
    let inBlock = false;
    let count = 0;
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
        for (const re of SINK_PATTERNS) {
            re.lastIndex = 0;
            count += (line.match(re) || []).length;
        }
    }
    return count;
}

export function scanTree(srcDir = SRC_DIR) {
    const counts = {};
    for (const file of collectSourceFiles(srcDir)) {
        const n = countSinks(fs.readFileSync(file, 'utf8'));
        if (n > 0) counts[path.relative(ROOT_DIR, file).replace(/\\/g, '/')] = n;
    }
    return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

export function compare(current, baseline) {
    const regressions = [];
    const improvements = [];
    for (const [file, n] of Object.entries(current)) {
        const budget = baseline[file] ?? 0;
        if (n > budget) regressions.push({ file, n, budget });
        else if (n < budget) improvements.push({ file, n, budget });
    }
    for (const [file, budget] of Object.entries(baseline)) {
        if (!(file in current)) improvements.push({ file, n: 0, budget });
    }
    return { regressions, improvements };
}

function main() {
    const current = scanTree();
    const total = Object.values(current).reduce((a, b) => a + b, 0);

    if (process.argv.includes('--update')) {
        fs.writeFileSync(BASELINE_PATH, JSON.stringify(current, null, 2) + '\n');
        console.log(`[innerhtml] baseline updated: ${total} sinks in ${Object.keys(current).length} files.`);
        return;
    }

    const baseline = fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) : {};
    const { regressions, improvements } = compare(current, baseline);

    if (regressions.length > 0) {
        console.error('[innerhtml] FAIL: raw HTML sinks grew beyond the recorded budget:');
        for (const r of regressions) console.error(`  - ${r.file}: ${r.n} (budget ${r.budget})`);
        console.error('Render with textContent/createElement, or escape every interpolation with escapeHtml().');
        process.exit(1);
    }

    console.log(`[innerhtml] PASS: ${total} sinks in ${Object.keys(current).length} files, none above budget.`);
    if (improvements.length > 0) {
        console.log(`[innerhtml] ${improvements.length} file(s) below budget; run with --update to ratchet the baseline down.`);
    }
}

const isDirect = typeof process.argv[1] === 'string'
    && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirect) main();
