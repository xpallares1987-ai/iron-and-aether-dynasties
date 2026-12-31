import { isPlainObject, readStoredJson } from '../core/storage';
import { h } from './dom';
import { formatDuration } from './UIConstants';

export interface RunEntry {
    id: string;
    name: string;
    mode: string;
    outcome: 'Victory' | 'Defeat';
    waves: number;
    kills: number;
    unitsLost: number;
    goldEarned: number;
    timeSurvived: number;
    timestamp: number;
}

const LEADERBOARD_STORAGE_SLOT = 'rts_leaderboard_v2';

function isRunEntryList(v: unknown): v is RunEntry[] {
    return (
        Array.isArray(v) &&
        v.every(
            (e) =>
                isPlainObject(e) &&
                typeof e.id === 'string' &&
                typeof e.name === 'string' &&
                typeof e.mode === 'string' &&
                (e.outcome === 'Victory' || e.outcome === 'Defeat') &&
                typeof e.waves === 'number' && Number.isFinite(e.waves) &&
                typeof e.kills === 'number' && Number.isFinite(e.kills) &&
                typeof e.unitsLost === 'number' && Number.isFinite(e.unitsLost) &&
                typeof e.goldEarned === 'number' && Number.isFinite(e.goldEarned) &&
                typeof e.timeSurvived === 'number' && Number.isFinite(e.timeSurvived) &&
                typeof e.timestamp === 'number' && Number.isFinite(e.timestamp),
        )
    );
}

function formatTime(secs: number): string {
    return formatDuration(secs);
}

function modeLabel(mode: string): string {
    if (mode === 'HoldTheLine') return 'Hold the Line';
    if (mode === 'Escort') return 'Escort';
    if (mode === 'siege_citadel' || mode === 'SiegeCitadel') return 'Siege Citadel';
    if (mode === 'archipelago_sirens' || mode === 'ArchipelagoSirens') return 'Archipelago';
    return 'Sandbox';
}

export function loadEntries(): RunEntry[] {
    return readStoredJson<RunEntry[]>(LEADERBOARD_STORAGE_SLOT, [], isRunEntryList);
}

export function saveEntry(entry: Omit<RunEntry, 'id' | 'name'>): RunEntry {
    const entries = loadEntries();
    const runNum = entries.length + 1;
    const d = new Date(Date.now());
    const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const newEntry: RunEntry = {
        ...entry,
        id: `run_${Date.now()}`,
        name: `Run #${runNum} - ${dateStr}`,
    };
    entries.push(newEntry);
    entries.sort((a, b) => b.waves - a.waves || b.kills - a.kills);
    const trimmed = entries.slice(0, 10);
    try {
        localStorage.setItem(LEADERBOARD_STORAGE_SLOT, JSON.stringify(trimmed));
    } catch {
        // Ignore quota/private-mode storage failures
    }
    return newEntry;
}

export function clearEntries(): void {
    try {
        localStorage.removeItem(LEADERBOARD_STORAGE_SLOT);
    } catch {
        // Ignore storage errors
    }
}

let activeFilter = 'all';

function renderTable(filter: string) {
    const all = loadEntries();
    const filtered = filter === 'all' ? all : all.filter(e => e.mode === filter);
    const empty = document.getElementById('leaderboard-empty')!;
    const table = document.getElementById('leaderboard-table')! as HTMLTableElement;
    const tbody = document.getElementById('leaderboard-body')!;

    if (filtered.length === 0) {
        empty.style.display = 'block';
        table.style.display = 'none';
        return;
    }
    empty.style.display = 'none';
    table.style.display = 'table';

    const rankColors = ['#fbbf24', '#94a3b8', '#b45309'];
    const rows = filtered.map((entry, i) => {
        const isVictory = entry.outcome === 'Victory';
        const rankColor = i < 3 ? rankColors[i] : '#6b7280';
        const medal = i === 0 ? 'Gold' : i === 1 ? 'Silver' : i === 2 ? 'Bronze' : `${i + 1}`;
        return h(
            'tr',
            {
                style: `border-bottom: 1px solid #1f2937;${i === 0 ? ' background: rgba(251, 191, 36, 0.05);' : ''}`,
            },
            h('td', { style: `padding: 10px 4px; color: ${rankColor}; font-weight: bold;` }, medal),
            h(
                'td',
                { style: 'padding: 10px 4px; color: #f1f5f9; font-size: 0.85rem;' },
                entry.name,
                h('br'),
                h('span', { style: `font-size: 0.75rem; color: ${isVictory ? '#22c55e' : '#ef4444'};` }, entry.outcome),
            ),
            h('td', { style: 'padding: 10px 4px; color: #94a3b8; font-size: 0.82rem;' }, modeLabel(entry.mode)),
            h('td', { style: 'padding: 10px 4px; text-align: right; color: #f97316; font-weight: bold; font-variant-numeric: tabular-nums;' }, entry.waves),
            h('td', { style: 'padding: 10px 4px; text-align: right; color: #60a5fa; font-variant-numeric: tabular-nums;' }, Number(entry.kills || 0).toLocaleString()),
            h('td', { style: 'padding: 10px 4px; text-align: right; color: #f87171; font-variant-numeric: tabular-nums;' }, entry.unitsLost),
            h('td', { style: 'padding: 10px 4px; text-align: right; color: #facc15; font-variant-numeric: tabular-nums;' }, Number(entry.goldEarned || 0).toLocaleString()),
            h('td', { style: 'padding: 10px 4px; text-align: right; color: #a3e635; font-size: 0.82rem; font-variant-numeric: tabular-nums;' }, formatTime(entry.timeSurvived)),
        );
    });
    tbody.replaceChildren(...rows);
}

export function initLeaderboardUI(): void {
    const openBtn = document.getElementById('open-leaderboard-btn');
    const overlay = document.getElementById('leaderboard-overlay');
    const closeBtn = document.getElementById('close-leaderboard-btn');
    const clearBtn = document.getElementById('clear-leaderboard-btn');
    const filterBtns = document.querySelectorAll<HTMLButtonElement>('.lb-filter-btn');

    if (openBtn && overlay) {
        openBtn.addEventListener('click', () => {
            overlay.classList.remove('hidden');
            renderTable(activeFilter);
        });
    }
    if (closeBtn && overlay) closeBtn.addEventListener('click', () => overlay.classList.add('hidden'));
    if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.add('hidden'); });

    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => { b.style.background = '#1e293b'; b.style.color = '#94a3b8'; b.classList.remove('active'); });
            btn.style.background = '#374151';
            btn.style.color = '#f9fafb';
            btn.classList.add('active');
            activeFilter = btn.dataset.mode ?? 'all';
            renderTable(activeFilter);
        });
    });

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (confirm('Clear all run history? This cannot be undone.')) {
                clearEntries();
                renderTable(activeFilter);
            }
        });
    }
}
