import { isNumberRecord, isPlainObject, isStringArray, readStoredJson } from '../core/storage';

export const CODEX_DISCOVERIES_KEY = 'rts_codex_discoveries';
const COMPLETED_SCENARIOS_STORAGE_KEY = 'rts_completed_scenarios';
const SCENARIO_STARS_STORAGE_KEY = 'rts_scenario_stars';

const TRACKED_HERO_ARTIFACT_IDS = new Set<string>([
    'relic_shard',
    'relic_titan_heart',
    'relic_broodmother_eye',
    'relic_leviathan_trident',
    'relic_phoenix_core',
    'relic_heart_firelord',
    'relic_eye_leviathan',
    'relic_tome_void',
    'artifact_flamebringer',
    'artifact_frostmourne',
    'artifact_thunderfury',
    'artifact_dragon_plate',
    'artifact_glacial_cuirass',
    'artifact_arcane_singularity',
    'mask_of_death',
    'boots_of_elusion',
    'aegis_immortal',
    'orb_elements',
    'tome_mastery',
]);

export interface CodexDiscoveryState {
    /** Discovered artifact IDs (ITEM_DATABASE ids or 'boon:<boonId>') */
    artifacts: string[];
    /** Epoch ms timestamp when each artifact was first archived */
    discoveredAt: Record<string, number>;
}

/**
 * Foundational Concord archive records already cataloged when a player first
 * opens the Codex, ensuring the library feels immediately alive while leaving
 * campaign, forged, and World Boss artifacts to be unearthed through play.
 */
export const STARTER_CODEX_ARTIFACTS: readonly string[] = [
    'relic_shard',
    'orb_elements',
    'boon:holy_radiance',
];

/**
 * Campaign scenarios that unearth specific mythical artifacts upon victory.
 * Keys correspond directly to scenario IDs in `src/config/Scenarios.ts`.
 */
export const CAMPAIGN_ARTIFACT_UNLOCKS: Record<string, readonly string[]> = {
    human_ch1: ['boon:ironclad_bastion'],
    human_ch2: ['artifact_dragon_plate'],
    human_ch3: ['aegis_immortal'],
    human_ch4: ['boon:heroic_mastery', 'artifact_flamebringer'],
    undead_ch1: ['mask_of_death', 'boon:corpse_combustion'],
    undead_ch2: ['artifact_frostmourne'],
    undead_ch3: ['artifact_glacial_cuirass'],
    orc_ch1: ['boon:blood_frenzy'],
    orc_ch2: ['artifact_thunderfury'],
    orc_ch3: ['relic_heart_firelord', 'boon:avatar_of_wrath'],
    ne_ch1: ['boots_of_elusion'],
    ne_ch2: ['relic_broodmother_eye'],
    ne_ch3: ['tome_mastery', 'artifact_arcane_singularity'],
    highseas_ch1: ['relic_leviathan_trident'],
    highseas_ch4: ['relic_eye_leviathan'],
    archipelago_armada: ['relic_eye_leviathan'],
    archipelago_sirens: ['relic_leviathan_trident', 'relic_eye_leviathan'],
    siege_citadel: ['relic_tome_void', 'artifact_frostmourne'],
    boss_hunt: ['relic_titan_heart', 'relic_phoenix_core'],
    td_arena: ['boon:chain_lightning', 'artifact_arcane_singularity'],
};

function isCodexDiscoveryState(value: unknown): value is CodexDiscoveryState {
    if (!isPlainObject(value)) return false;
    if (!isStringArray(value.artifacts)) return false;
    if (value.discoveredAt !== undefined && !isNumberRecord(value.discoveredAt)) return false;
    return true;
}

function defaultState(): CodexDiscoveryState {
    return {
        artifacts: [],
        discoveredAt: {},
    };
}

function writeCodexDiscoveries(state: CodexDiscoveryState): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(CODEX_DISCOVERIES_KEY, JSON.stringify(state));
    } catch {
        // Ignore storage quota or headless restrictions.
    }
}

export function readCodexDiscoveries(): CodexDiscoveryState {
    const raw = readStoredJson<CodexDiscoveryState>(
        CODEX_DISCOVERIES_KEY,
        defaultState(),
        isCodexDiscoveryState,
    );
    return {
        artifacts: Array.from(new Set(raw.artifacts)),
        discoveredAt: { ...(raw.discoveredAt || {}) },
    };
}

export function getCompletedCampaignScenarios(): string[] {
    return readStoredJson<string[]>(COMPLETED_SCENARIOS_STORAGE_KEY, [], isStringArray);
}

export function getCampaignScenarioStars(): Record<string, number> {
    return readStoredJson<Record<string, number>>(SCENARIO_STARS_STORAGE_KEY, {}, isNumberRecord);
}

/**
 * Records a discovered artifact ID (from HeroManager item pickup/synthesis or
 * campaign relic recovery). Returns true if this is a brand-new discovery.
 */
export function recordArtifactDiscovery(artifactId: string): boolean {
    if (!artifactId) return false;
    const state = readCodexDiscoveries();
    if (state.artifacts.includes(artifactId)) return false;
    state.artifacts.push(artifactId);
    state.discoveredAt[artifactId] = Date.now();
    writeCodexDiscoveries(state);
    return true;
}

/**
 * Records a hero item pickup or synthesis only when the item is a tracked
 * Codex mythical artifact, avoiding consumables/scrolls cluttering storage.
 */
export function recordHeroItemDiscovery(itemId: string): boolean {
    if (!TRACKED_HERO_ARTIFACT_IDS.has(itemId)) return false;
    return recordArtifactDiscovery(itemId);
}

/**
 * Records a discovered Relic Boon ID when claimed via BoonManager.
 */
export function recordBoonDiscovery(boonId: string): boolean {
    if (!boonId) return false;
    return recordArtifactDiscovery(`boon:${boonId}`);
}

/**
 * Synchronizes campaign-tied artifact unlocks for all completed scenarios.
 * Returns any newly unlocked artifact IDs.
 */
export function syncCampaignCodexUnlocks(completedScenarios?: readonly string[]): string[] {
    const completed = completedScenarios ?? getCompletedCampaignScenarios();
    if (completed.length === 0) return [];

    const state = readCodexDiscoveries();
    const existing = new Set(state.artifacts);
    const newlyUnlocked: string[] = [];
    const now = Date.now();

    for (const scenarioId of completed) {
        const rewards = CAMPAIGN_ARTIFACT_UNLOCKS[scenarioId];
        if (!rewards) continue;
        for (const artifactId of rewards) {
            if (!existing.has(artifactId)) {
                existing.add(artifactId);
                state.artifacts.push(artifactId);
                state.discoveredAt[artifactId] = now;
                newlyUnlocked.push(artifactId);
            }
        }
    }

    if (newlyUnlocked.length > 0) {
        writeCodexDiscoveries(state);
    }
    return newlyUnlocked;
}

/**
 * Returns the complete Set of currently discovered artifact IDs, combining
 * starter Concord records, persisted gameplay discoveries, and campaign clears.
 */
export function getDiscoveredArtifactIdSet(completedScenarios?: readonly string[]): Set<string> {
    const discovered = new Set<string>(STARTER_CODEX_ARTIFACTS);
    const stored = readCodexDiscoveries();
    for (const id of stored.artifacts) {
        discovered.add(id);
    }
    const completed = completedScenarios ?? getCompletedCampaignScenarios();
    for (const scenarioId of completed) {
        const rewards = CAMPAIGN_ARTIFACT_UNLOCKS[scenarioId];
        if (!rewards) continue;
        for (const id of rewards) {
            discovered.add(id);
        }
    }
    return discovered;
}

/** Clears saved Codex discoveries (primarily for tests). */
export function resetCodexDiscoveries(): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.removeItem(CODEX_DISCOVERIES_KEY);
    } catch {
        // Ignore storage errors.
    }
}

// ==========================================
// CODEX BOOKMARKS (FAVORITES) PERSISTENCE
// ==========================================

export const CODEX_BOOKMARKS_KEY = 'rts_codex_bookmarks';

export type CodexBookmarkKind = 'faction' | 'unit' | 'artifact';

export interface CodexBookmarkRecord {
    /** Canonical key `${kind}:${entryId}` */
    key: string;
    kind: CodexBookmarkKind;
    entryId: string;
    /** Epoch ms timestamp when the player bookmarked this entry */
    savedAt: number;
}

interface CodexBookmarksStoreState {
    items: CodexBookmarkRecord[];
}

export function makeCodexBookmarkKey(kind: CodexBookmarkKind, entryId: string): string {
    return `${kind}:${entryId}`;
}

function isCodexBookmarkKind(value: unknown): value is CodexBookmarkKind {
    return value === 'faction' || value === 'unit' || value === 'artifact';
}

function isCodexBookmarkRecord(value: unknown): value is CodexBookmarkRecord {
    if (!isPlainObject(value)) return false;
    if (typeof value.key !== 'string' || !value.key) return false;
    if (!isCodexBookmarkKind(value.kind)) return false;
    if (typeof value.entryId !== 'string' || !value.entryId) return false;
    if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)) return false;
    return true;
}

function isCodexBookmarksStoreState(value: unknown): value is CodexBookmarksStoreState {
    if (!isPlainObject(value)) return false;
    if (!Array.isArray(value.items)) return false;
    return value.items.every(isCodexBookmarkRecord);
}

function writeCodexBookmarks(items: CodexBookmarkRecord[]): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(CODEX_BOOKMARKS_KEY, JSON.stringify({ items }));
    } catch {
        // Ignore storage quota or headless restrictions.
    }
}

/**
 * Reads all saved Codex bookmarks, deduplicated by canonical key and sorted
 * newest-first so recently saved favorites appear at the top.
 */
export function readCodexBookmarks(): CodexBookmarkRecord[] {
    const raw = readStoredJson<CodexBookmarksStoreState>(
        CODEX_BOOKMARKS_KEY,
        { items: [] },
        isCodexBookmarksStoreState,
    );
    const seen = new Set<string>();
    const deduped: CodexBookmarkRecord[] = [];
    for (const item of raw.items) {
        const canonicalKey = makeCodexBookmarkKey(item.kind, item.entryId);
        if (seen.has(canonicalKey)) continue;
        seen.add(canonicalKey);
        deduped.push({
            key: canonicalKey,
            kind: item.kind,
            entryId: item.entryId,
            savedAt: item.savedAt,
        });
    }
    deduped.sort((a, b) => b.savedAt - a.savedAt);
    return deduped;
}

export function getCodexBookmarkKeySet(): Set<string> {
    return new Set(readCodexBookmarks().map((item) => item.key));
}

export function isCodexEntryBookmarked(kind: CodexBookmarkKind, entryId: string): boolean {
    if (!entryId) return false;
    return getCodexBookmarkKeySet().has(makeCodexBookmarkKey(kind, entryId));
}

/**
 * Toggles bookmark state for a Codex entry.
 * Returns `true` if the entry is now bookmarked, `false` if it was removed.
 */
export function toggleCodexBookmark(kind: CodexBookmarkKind, entryId: string): boolean {
    if (!entryId) return false;
    const key = makeCodexBookmarkKey(kind, entryId);
    const existing = readCodexBookmarks();
    const idx = existing.findIndex((item) => item.key === key);
    if (idx >= 0) {
        existing.splice(idx, 1);
        writeCodexBookmarks(existing);
        return false;
    }
    const next: CodexBookmarkRecord[] = [
        { key, kind, entryId, savedAt: Date.now() },
        ...existing,
    ];
    writeCodexBookmarks(next);
    return true;
}

export function removeCodexBookmark(kind: CodexBookmarkKind, entryId: string): boolean {
    if (!entryId) return false;
    const key = makeCodexBookmarkKey(kind, entryId);
    const existing = readCodexBookmarks();
    const filtered = existing.filter((item) => item.key !== key);
    if (filtered.length === existing.length) return false;
    writeCodexBookmarks(filtered);
    return true;
}

export function clearCodexBookmarks(): void {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.removeItem(CODEX_BOOKMARKS_KEY);
    } catch {
        // Ignore storage errors.
    }
}

