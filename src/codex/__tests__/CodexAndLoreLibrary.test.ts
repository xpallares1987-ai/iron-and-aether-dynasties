import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CODEX_ARTIFACTS,
    CODEX_FACTIONS,
    CODEX_QUICK_KEYWORDS,
    CODEX_UNITS,
    computeUnitStatComparison,
    filterArtifactsBySubTab,
    filterCodexArtifacts,
    filterCodexFactions,
    filterCodexUnits,
    getCodexCompletionStats,
    getFactionScenarios,
    getLegendaryArtifactStats,
    isLegendaryArtifact,
    resolveCodexBookmarks,
    searchCodexGlobal,
    tokenizeSearchQuery,
} from '../CodexCatalog';
import {
    CAMPAIGN_ARTIFACT_UNLOCKS,
    CODEX_BOOKMARKS_KEY,
    CODEX_DISCOVERIES_KEY,
    STARTER_CODEX_ARTIFACTS,
    clearCodexBookmarks,
    getCodexBookmarkKeySet,
    getDiscoveredArtifactIdSet,
    isCodexEntryBookmarked,
    makeCodexBookmarkKey,
    readCodexBookmarks,
    readCodexDiscoveries,
    recordArtifactDiscovery,
    recordBoonDiscovery,
    recordHeroItemDiscovery,
    removeCodexBookmark,
    resetCodexDiscoveries,
    syncCampaignCodexUnlocks,
    toggleCodexBookmark,
} from '../CodexProgressStore';
import { ITEM_DATABASE } from '../../items/ItemDatabase';
import { ALL_BOONS } from '../../relics/BoonManager';
import { Scenarios } from '../../config/Scenarios';
import { COMPLETED_SCENARIOS_KEY, SCENARIO_STARS_KEY, recordScenarioVictory } from '../../core/matchResult';
import { CodexModal } from '../../ui/modals/CodexModal';
import { computeCardTiltMetrics } from '../../ui/modals/ArtifactCardTiltEffect';
import {
    CODEX_AUDIO_MUTED_KEY,
    CodexAudioEngine,
    buildCodexVoicePhrase,
    getCodexVoiceProfile,
} from '../../audio/CodexAudioEngine';
import { ALL_ICONS } from '../../ui/IconHelper';

// Minimal headless DOM mock matching repo HUD/modal test patterns
class FakeClassList {
    private set = new Set<string>();
    add(...tokens: string[]) {
        tokens.forEach((t) => this.set.add(t));
    }
    remove(...tokens: string[]) {
        tokens.forEach((t) => this.set.delete(t));
    }
    contains(token: string) {
        return this.set.has(token);
    }
    setFromString(str: string) {
        this.set = new Set(str.split(/\s+/).filter(Boolean));
    }
    toString() {
        return Array.from(this.set).join(' ');
    }
}

class FakeTextNode {
    public textContent: string;
    constructor(textContent: string) {
        this.textContent = textContent;
    }
}

class FakeElement {
    public tagName: string;
    public id = '';
    public type = '';
    public src = '';
    public alt = '';
    public value = '';
    public title = '';
    public disabled = false;
    public style: { cssText: string } = { cssText: '' };
    public classList = new FakeClassList();
    public children: Array<FakeElement | FakeTextNode> = [];
    public parentElement: FakeElement | null = null;
    public attrs: Record<string, string> = {};
    private listeners: Record<string, Array<(ev: any) => void>> = {};

    constructor(tagName: string) {
        this.tagName = tagName;
    }

    get className(): string {
        return this.classList.toString();
    }
    set className(val: string) {
        this.classList.setFromString(val);
    }

    get textContent(): string {
        return this.children
            .map((c) => (c instanceof FakeTextNode ? c.textContent : c.textContent))
            .join('');
    }
    set textContent(val: string) {
        this.children = val ? [new FakeTextNode(val)] : [];
    }

    setAttribute(k: string, v: string) {
        this.attrs[k] = v;
    }
    getAttribute(k: string): string | null {
        return k in this.attrs ? this.attrs[k] : null;
    }
    appendChild(child: FakeElement | FakeTextNode) {
        if (child instanceof FakeElement) {
            child.parentElement = this;
        }
        this.children.push(child);
        return child;
    }
    removeChild(child: FakeElement | FakeTextNode) {
        const idx = this.children.indexOf(child);
        if (idx >= 0) this.children.splice(idx, 1);
        if (child instanceof FakeElement) child.parentElement = null;
    }
    replaceChildren(...nodes: Array<FakeElement | FakeTextNode>) {
        this.children = [];
        for (const n of nodes) this.appendChild(n);
    }
    addEventListener(event: string, fn: (ev: any) => void) {
        if (!this.listeners[event]) this.listeners[event] = [];
        this.listeners[event].push(fn);
    }
    dispatchEvent(event: string, payload: Record<string, unknown> = {}) {
        const fns = this.listeners[event] || [];
        for (const fn of fns) fn({ target: this, ...payload });
    }
    click() {
        this.dispatchEvent('click');
    }
    querySelector(selector: string): FakeElement | null {
        return this.querySelectorAll(selector)[0] ?? null;
    }
    querySelectorAll(selector: string): FakeElement[] {
        const results: FakeElement[] = [];
        const walk = (node: FakeElement) => {
            for (const c of node.children) {
                if (!(c instanceof FakeElement)) continue;
                if (matchesSimpleSelector(c, selector)) results.push(c);
                walk(c);
            }
        };
        walk(this);
        return results;
    }
}

function matchesSimpleSelector(el: FakeElement, selector: string): boolean {
    if (selector.startsWith('#')) return el.id === selector.slice(1);
    if (selector.startsWith('.')) return el.classList.contains(selector.slice(1));
    const attrMatch = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (attrMatch) {
        const [, attr, val] = attrMatch;
        if (val === undefined) return attr in el.attrs;
        return el.attrs[attr] === val;
    }
    return el.tagName.toLowerCase() === selector.toLowerCase();
}

function createMemoryStorage() {
    const map = new Map<string, string>();
    return {
        getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
        setItem: (k: string, v: string) => {
            map.set(k, String(v));
        },
        removeItem: (k: string) => {
            map.delete(k);
        },
        clear: () => map.clear(),
    };
}

describe('CodexCatalog integrity and filters', () => {
    it('defines all four playable dynasties with valid doctrines and campaign scenarios', () => {
        expect(CODEX_FACTIONS.map((f) => f.id)).toEqual(['Humans', 'Undead', 'Orcs', 'NightElves']);
        for (const faction of CODEX_FACTIONS) {
            expect(faction.chronicleEras.length).toBeGreaterThanOrEqual(3);
            expect(faction.doctrines.length).toBe(2);
            expect(faction.notableChampions.length).toBeGreaterThanOrEqual(2);
            const scenarios = getFactionScenarios(faction);
            expect(scenarios.length).toBe(faction.campaignScenarioIds.length);
            for (const sc of scenarios) {
                expect(Scenarios[sc.id]).toBeDefined();
            }
        }
    });

    it('contains valid unit encyclopedia entries with portraits and positive health', () => {
        expect(CODEX_UNITS.length).toBeGreaterThanOrEqual(30);
        const ids = new Set<string>();
        for (const unit of CODEX_UNITS) {
            expect(ids.has(unit.id)).toBe(false);
            ids.add(unit.id);
            expect(unit.portrait.startsWith('/assets/') || unit.portrait.startsWith('/portraits/')).toBe(true);
            expect(unit.stats.hp).toBeGreaterThan(0);
            expect(unit.abilities.length).toBeGreaterThan(0);
        }
    });

    it('backs every mythical artifact with real ITEM_DATABASE or ALL_BOONS definitions', () => {
        expect(CODEX_ARTIFACTS.length).toBeGreaterThanOrEqual(20);
        const boonIds = new Set(ALL_BOONS.map((b) => b.id));
        for (const artifact of CODEX_ARTIFACTS) {
            if (artifact.id.startsWith('boon:')) {
                expect(boonIds.has(artifact.id.slice(5))).toBe(true);
            } else {
                expect(ITEM_DATABASE[artifact.id]).toBeDefined();
            }
            expect(artifact.name.length).toBeGreaterThan(0);
            expect(artifact.lore.length).toBeGreaterThan(20);
            expect(artifact.discoveryHint.length).toBeGreaterThan(10);
        }

        const flamebringer = CODEX_ARTIFACTS.find((a) => a.id === 'artifact_flamebringer');
        expect(flamebringer?.recipeComponents?.length).toBeGreaterThan(0);
    });

    it('filters units by faction, role, and search query', () => {
        const humanHeroes = filterCodexUnits(CODEX_UNITS, {
            faction: 'Humans',
            role: 'Hero',
            query: '',
        });
        expect(humanHeroes.length).toBeGreaterThanOrEqual(3);
        expect(humanHeroes.every((u) => u.faction === 'Humans' && u.role === 'Hero')).toBe(true);

        const krakenSearch = filterCodexUnits(CODEX_UNITS, {
            faction: 'All',
            role: 'All',
            query: 'abyssal kraken boss',
        });
        expect(krakenSearch.map((u) => u.id)).toEqual(['abyssal_kraken']);
    });

    it('filters artifacts by category, discovery status, and avoids spoiling sealed artifact names in search', () => {
        const discovered = new Set<string>(['relic_shard']);

        const discoveredOnly = filterCodexArtifacts(CODEX_ARTIFACTS, discovered, {
            category: 'All',
            status: 'Discovered',
            query: '',
        });
        expect(discoveredOnly.map((a) => a.id)).toEqual(['relic_shard']);

        // Searching the secret name of an undiscovered artifact should not spoil it
        const secretNameSearch = filterCodexArtifacts(CODEX_ARTIFACTS, discovered, {
            category: 'All',
            status: 'Undiscovered',
            query: 'Flamebringer',
        });
        expect(secretNameSearch.some((a) => a.id === 'artifact_flamebringer')).toBe(false);

        // Searching its discovery clue ("Runeforge") does match
        const clueSearch = filterCodexArtifacts(CODEX_ARTIFACTS, discovered, {
            category: 'Forged Artifact',
            status: 'Undiscovered',
            query: 'Runeforge',
        });
        expect(clueSearch.length).toBeGreaterThanOrEqual(4);
    });

    it('computes accurate Codex completion stats', () => {
        const stats = getCodexCompletionStats(
            new Set<string>(['relic_shard', 'artifact_flamebringer']),
            ['human_ch1', 'undead_ch2'],
        );
        expect(stats.discoveredArtifacts).toBe(2);
        expect(stats.totalArtifacts).toBe(CODEX_ARTIFACTS.length);
        expect(stats.completedChapters).toBe(2);
        expect(stats.totalFactions).toBe(4);
        expect(stats.totalUnits).toBe(CODEX_UNITS.length);
    });

    it('filters artifacts by dedicated sub-tabs and computes legendary artifact progress', () => {
        const legendary = filterArtifactsBySubTab(CODEX_ARTIFACTS, 'legendary');
        expect(legendary.length).toBeGreaterThanOrEqual(15);
        expect(legendary.every((a) => isLegendaryArtifact(a))).toBe(true);

        const boons = filterArtifactsBySubTab(CODEX_ARTIFACTS, 'boons');
        expect(boons.length).toBeGreaterThanOrEqual(5);
        expect(boons.every((a) => a.category === 'Relic Boon')).toBe(true);

        const all = filterArtifactsBySubTab(CODEX_ARTIFACTS, 'all');
        expect(all.length).toBe(CODEX_ARTIFACTS.length);

        const legStats = getLegendaryArtifactStats(new Set(['orb_elements', 'relic_shard']));
        expect(legStats.discovered).toBe(1); // orb_elements is Legendary; relic_shard is Epic
        expect(legStats.total).toBe(legendary.length);
    });

    it('computes normalized unit stat comparisons with separate scales for standard units and World Bosses', () => {
        const footman = CODEX_UNITS.find((u) => u.id === 'fighter')!;
        const boss = CODEX_UNITS.find((u) => u.id === 'abyssal_kraken')!;

        const stdComp = computeUnitStatComparison(footman);
        expect(stdComp.scaleLabel).toBe('Standard Army Scale');
        expect(stdComp.effectiveToughness).toBeGreaterThan(footman.stats.hp);
        expect(stdComp.bars.length).toBe(5);
        expect(stdComp.bars.every((b) => b.pct >= 6 && b.pct <= 100)).toBe(true);

        const bossComp = computeUnitStatComparison(boss);
        expect(bossComp.scaleLabel).toBe('World Boss Scale');
        expect(bossComp.effectiveToughness).toBeGreaterThan(boss.stats.hp);
    });

    it('supports real-time multi-keyword search across factions, units, and artifacts with scope filtering', () => {
        expect(tokenizeSearchQuery('  Frost,   Undead frost ')).toEqual(['frost', 'undead']);
        expect(CODEX_QUICK_KEYWORDS.length).toBeGreaterThanOrEqual(6);

        const dominionFactions = filterCodexFactions(CODEX_FACTIONS, 'sepulchre morvane');
        expect(dominionFactions.map((f) => f.id)).toEqual(['Undead']);

        const discovered = new Set<string>(['orb_elements', 'artifact_frostmourne']);
        const frostAll = searchCodexGlobal('frost', discovered, 'all');
        expect(frostAll.factions.some((f) => f.id === 'Undead')).toBe(true);
        expect(frostAll.units.some((u) => u.id === 'rimecaller')).toBe(true);
        expect(frostAll.artifacts.some((a) => a.id === 'artifact_frostmourne')).toBe(true);
        expect(frostAll.totalCount).toBe(
            frostAll.factions.length + frostAll.units.length + frostAll.artifacts.length,
        );

        const unitsOnly = searchCodexGlobal('frost', discovered, 'units');
        expect(unitsOnly.factions.length).toBe(0);
        expect(unitsOnly.artifacts.length).toBe(0);
        expect(unitsOnly.units.length).toBeGreaterThan(0);
    });

    it('resolves saved bookmarks against catalog entries and hides sealed artifact names', () => {
        const records = [
            { key: 'faction:Humans', kind: 'faction' as const, entryId: 'Humans', savedAt: 300 },
            { key: 'unit:paladin', kind: 'unit' as const, entryId: 'paladin', savedAt: 200 },
            { key: 'artifact:orb_elements', kind: 'artifact' as const, entryId: 'orb_elements', savedAt: 150 },
            { key: 'artifact:artifact_flamebringer', kind: 'artifact' as const, entryId: 'artifact_flamebringer', savedAt: 100 },
            { key: 'unit:nonexistent_unit', kind: 'unit' as const, entryId: 'nonexistent_unit', savedAt: 50 },
        ];
        const discovered = new Set<string>(['orb_elements']);

        const all = resolveCodexBookmarks(records, discovered, 'all');
        expect(all.length).toBe(4);
        expect(all[0].kind).toBe('faction');
        expect(all[1].kind).toBe('unit');
        expect(all[2].kind === 'artifact' && all[2].discovered).toBe(true);
        expect(all[3].kind === 'artifact' && all[3].discovered).toBe(false);

        const artifactsOnly = resolveCodexBookmarks(records, discovered, 'artifact');
        expect(artifactsOnly.length).toBe(2);
    });
});

describe('CodexProgressStore persistence and live unlocks', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', createMemoryStorage());
        resetCodexDiscoveries();
        clearCodexBookmarks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('includes starter relics by default and deduplicates new artifact discoveries', () => {
        const initial = getDiscoveredArtifactIdSet([]);
        for (const id of STARTER_CODEX_ARTIFACTS) {
            expect(initial.has(id)).toBe(true);
        }

        expect(recordArtifactDiscovery('relic_heart_firelord')).toBe(true);
        expect(recordArtifactDiscovery('relic_heart_firelord')).toBe(false);
        expect(readCodexDiscoveries().artifacts).toEqual(['relic_heart_firelord']);
    });

    it('filters hero item pickups to tracked mythical artifacts and records boons', () => {
        expect(recordHeroItemDiscovery('potion_heal')).toBe(false);
        expect(recordHeroItemDiscovery('artifact_frostmourne')).toBe(true);
        expect(recordBoonDiscovery('avatar_of_wrath')).toBe(true);

        const discovered = getDiscoveredArtifactIdSet([]);
        expect(discovered.has('artifact_frostmourne')).toBe(true);
        expect(discovered.has('boon:avatar_of_wrath')).toBe(true);
        expect(discovered.has('potion_heal')).toBe(false);
    });

    it('automatically unlocks campaign-linked artifacts when recordScenarioVictory is called', () => {
        recordScenarioVictory('human_ch4', 3);

        const discovered = getDiscoveredArtifactIdSet();
        for (const expectedId of CAMPAIGN_ARTIFACT_UNLOCKS.human_ch4) {
            expect(discovered.has(expectedId)).toBe(true);
        }
        expect(JSON.parse(localStorage.getItem(COMPLETED_SCENARIOS_KEY) || '[]')).toContain('human_ch4');
        expect(JSON.parse(localStorage.getItem(SCENARIO_STARS_KEY) || '{}').human_ch4).toBe(3);

        // Idempotent resync returns empty array
        expect(syncCampaignCodexUnlocks(['human_ch4'])).toEqual([]);
    });

    it('recovers gracefully from corrupt localStorage JSON', () => {
        localStorage.setItem(CODEX_DISCOVERIES_KEY, '{not-valid-json');
        expect(readCodexDiscoveries()).toEqual({ artifacts: [], discoveredAt: {} });
        expect(recordArtifactDiscovery('relic_titan_heart')).toBe(true);
        expect(readCodexDiscoveries().artifacts).toEqual(['relic_titan_heart']);
    });

    it('persists, toggles, removes, clears, and recovers Codex bookmarks cleanly', () => {
        expect(readCodexBookmarks()).toEqual([]);
        expect(isCodexEntryBookmarked('faction', 'Humans')).toBe(false);

        expect(toggleCodexBookmark('faction', 'Humans')).toBe(true);
        expect(toggleCodexBookmark('artifact', 'orb_elements')).toBe(true);
        expect(isCodexEntryBookmarked('faction', 'Humans')).toBe(true);
        expect(getCodexBookmarkKeySet().has(makeCodexBookmarkKey('artifact', 'orb_elements'))).toBe(true);

        // Toggling an existing bookmark removes it
        expect(toggleCodexBookmark('faction', 'Humans')).toBe(false);
        expect(isCodexEntryBookmarked('faction', 'Humans')).toBe(false);
        expect(readCodexBookmarks().map((b) => b.key)).toEqual(['artifact:orb_elements']);

        // Explicit removal & clear
        expect(removeCodexBookmark('artifact', 'orb_elements')).toBe(true);
        expect(removeCodexBookmark('artifact', 'orb_elements')).toBe(false);

        toggleCodexBookmark('unit', 'paladin');
        clearCodexBookmarks();
        expect(readCodexBookmarks()).toEqual([]);

        // Corrupt JSON recovery
        localStorage.setItem(CODEX_BOOKMARKS_KEY, '{corrupt-bookmarks');
        expect(readCodexBookmarks()).toEqual([]);
        expect(toggleCodexBookmark('unit', 'rimecaller')).toBe(true);
        expect(readCodexBookmarks().map((b) => b.key)).toEqual(['unit:rimecaller']);
    });
});

describe('CodexModal interactive UI behavior', () => {
    let host: FakeElement;

    beforeEach(() => {
        vi.stubGlobal('localStorage', createMemoryStorage());
        resetCodexDiscoveries();
        clearCodexBookmarks();
        host = new FakeElement('div');
        vi.stubGlobal('document', {
            body: host,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => new FakeTextNode(text),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('opens, switches tabs, jumps from Faction Champion to Unit Encyclopedia, and invokes onClose callback', () => {
        const playUIClick = vi.fn();
        const onClose = vi.fn();
        const modal = new CodexModal({
            audio: { playUIClick } as any,
            playerFaction: 'Humans',
        });

        expect(modal.isOpen()).toBe(false);
        modal.open({ onClose });
        expect(modal.isOpen()).toBe(true);
        expect(playUIClick).toHaveBeenCalled();

        // Default view is Faction Histories -> History Chronicles sub-tab with animated reveal
        expect(modal.overlayEl.textContent).toContain('Iron Concord');
        expect(modal.overlayEl.textContent).toContain('Valemont Citadel');
        expect(modal.overlayEl.textContent).toContain('Dynastic Chronicle Overview');
        expect(modal.overlayEl.querySelectorAll('.cdx-reveal-line').length).toBeGreaterThan(0);

        // Replay Reveal increments reveal generation to retrigger animation
        const revealSectionBefore = modal.overlayEl.querySelector('.cdx-lore-reveal-section');
        const genBefore = Number(revealSectionBefore?.getAttribute('data-reveal-gen') || '0');
        const replayBtn = modal.overlayEl.querySelector('[data-codex-replay-reveal="true"]') as HTMLElement | null;
        expect(replayBtn).not.toBeNull();
        replayBtn!.click();
        const revealSectionAfter = modal.overlayEl.querySelector('.cdx-lore-reveal-section');
        expect(Number(revealSectionAfter?.getAttribute('data-reveal-gen') || '0')).toBeGreaterThan(genBefore);

        // Switch Faction sub-tab to Asymmetry & Doctrines, then Notable Champions
        const doctrineSubTab = modal.overlayEl.querySelector('[data-faction-subtab="doctrine"]') as HTMLElement | null;
        expect(doctrineSubTab).not.toBeNull();
        doctrineSubTab!.click();
        expect(modal.overlayEl.textContent).toContain('Ascendancy Doctrine Branches');

        const championsSubTab = modal.overlayEl.querySelector('[data-faction-subtab="champions"]') as HTMLElement | null;
        expect(championsSubTab).not.toBeNull();
        championsSubTab!.click();

        // Clicking a Notable Champion (Aldric, unitTypeId 21) jumps straight to Unit Encyclopedia Stats
        const champBtn = modal.overlayEl.querySelector('[data-codex-champion="21"]') as HTMLElement | null;
        expect(champBtn).not.toBeNull();
        champBtn!.click();
        expect(modal.overlayEl.textContent).toContain('Paladin of Dawn');
        expect(modal.overlayEl.textContent).toContain('Combat Profile');
        expect(modal.overlayEl.textContent).toContain('Comparative Ratings');
        expect(modal.overlayEl.querySelectorAll('.cdx-bar-fill').length).toBe(5);

        // Switch Unit Encyclopedia sub-tabs: Tactics & Matchups -> Field Lore
        const tacticsSubTab = modal.overlayEl.querySelector('[data-unit-subtab="tactics"]') as HTMLElement | null;
        expect(tacticsSubTab).not.toBeNull();
        tacticsSubTab!.click();
        expect(modal.overlayEl.textContent).toContain('Strong Against');

        const unitLoreSubTab = modal.overlayEl.querySelector('[data-unit-subtab="lore"]') as HTMLElement | null;
        expect(unitLoreSubTab).not.toBeNull();
        unitLoreSubTab!.click();
        expect(modal.overlayEl.textContent).toContain('Archival Field Record');
        expect(modal.overlayEl.querySelectorAll('.cdx-reveal-line').length).toBeGreaterThan(0);

        // Filter units to Undead faction
        const undeadFilter = modal.overlayEl.querySelector('[data-unit-faction="Undead"]') as HTMLElement | null;
        expect(undeadFilter).not.toBeNull();
        undeadFilter!.click();
        expect(modal.overlayEl.textContent).toContain('Risen Skeleton');
        expect(modal.overlayEl.textContent).not.toContain('Iron Concord Footman');

        // Switch to Mythical Artifacts tab -> defaults to Legendary Artifacts sub-tab
        const artifactsTab = modal.overlayEl.querySelector('[data-codex-tab="artifacts"]') as HTMLElement | null;
        expect(artifactsTab).not.toBeNull();
        artifactsTab!.click();
        expect(modal.overlayEl.textContent).toContain('Legendary Mythical Artifacts');
        expect(modal.overlayEl.textContent).toContain('Sealed Relic');

        // Switch Artifact sub-tabs to Relic Boons and Full Reliquary
        const boonsSubTab = modal.overlayEl.querySelector('[data-artifact-subtab="boons"]') as HTMLElement | null;
        expect(boonsSubTab).not.toBeNull();
        boonsSubTab!.click();
        expect(modal.overlayEl.textContent).toContain('Empire Relic Boons');

        const fullSubTab = modal.overlayEl.querySelector('[data-artifact-subtab="all"]') as HTMLElement | null;
        expect(fullSubTab).not.toBeNull();
        fullSubTab!.click();
        expect(modal.overlayEl.textContent).toContain('Full Reliquary Archive');

        // Close modal and confirm pause-menu restoration callback fires once
        modal.close();
        expect(modal.isOpen()).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('unseals mythical artifacts dynamically once discovered in campaign or battle', () => {
        const modal = new CodexModal();
        modal.open({ tab: 'artifacts', artifactSubTab: 'legendary' });

        // Select Flamebringer while still sealed
        const sealedBtn = modal.overlayEl.querySelector('[data-codex-artifact="artifact_flamebringer"]') as HTMLElement | null;
        expect(sealedBtn).not.toBeNull();
        expect(sealedBtn!.getAttribute('data-discovered')).toBe('false');
        sealedBtn!.click();
        expect(modal.overlayEl.textContent).toContain('Uncharted Mythical Artifact');
        expect(modal.overlayEl.textContent).toContain('Discovery Clue');

        // Complete Act I Ch. 4 -> unlocks Flamebringer and re-open Codex
        recordScenarioVictory('human_ch4', 3);
        modal.open({ tab: 'artifacts', artifactSubTab: 'legendary' });

        const unsealedBtn = modal.overlayEl.querySelector('[data-codex-artifact="artifact_flamebringer"]') as HTMLElement | null;
        expect(unsealedBtn).not.toBeNull();
        expect(unsealedBtn!.getAttribute('data-discovered')).toBe('true');
        unsealedBtn!.click();
        expect(modal.overlayEl.textContent).toContain('Flamebringer');
        expect(modal.overlayEl.textContent).toContain('Forging & Synthesis Recipe');
        expect(modal.overlayEl.querySelectorAll('.cdx-reveal-line').length).toBeGreaterThan(0);
    });

    it('locates factions, units, and artifacts in real time via the global search bar and keyword filters', () => {
        const modal = new CodexModal();
        modal.open();

        const searchInput = modal.overlayEl.querySelector('#codex-global-search') as unknown as FakeElement;
        expect(searchInput).not.toBeNull();

        // Real-time typing into search input immediately shows cross-Codex matches
        searchInput.value = 'kraken';
        searchInput.dispatchEvent('input');
        expect(modal.overlayEl.querySelector('#codex-global-results')).not.toBeNull();
        expect(modal.overlayEl.textContent).toContain('Abyssal Kraken');

        // Clicking the unit result jumps directly into its Unit Encyclopedia dossier and clears search
        const krakenCard = modal.overlayEl.querySelector('[data-search-result-unit="abyssal_kraken"]') as HTMLElement | null;
        expect(krakenCard).not.toBeNull();
        krakenCard!.click();
        expect(modal.overlayEl.querySelector('#codex-global-results')).toBeNull();
        expect(modal.overlayEl.textContent).toContain('Abyssal Kraken');
        expect(modal.overlayEl.textContent).toContain('World Boss Scale');

        // Clicking a keyword filter button ("Blight") filters across the Codex immediately
        const blightBtn = modal.overlayEl.querySelector('[data-codex-keyword="Blight"]') as HTMLElement | null;
        expect(blightBtn).not.toBeNull();
        blightBtn!.click();
        expect(modal.overlayEl.querySelector('#codex-global-results')).not.toBeNull();
        expect(modal.overlayEl.querySelector('[data-search-result-faction="Undead"]')).not.toBeNull();

        // Narrowing search scope to Factions hides unit and artifact cards
        const factionsScope = modal.overlayEl.querySelector('[data-search-scope="factions"]') as HTMLElement | null;
        expect(factionsScope).not.toBeNull();
        factionsScope!.click();
        expect(modal.overlayEl.querySelector('[data-search-result-faction="Undead"]')).not.toBeNull();
        expect(modal.overlayEl.querySelectorAll('[data-search-result-unit]').length).toBe(0);

        // Clicking Clear exits search cleanly
        const clearBtn = modal.overlayEl.querySelector('#codex-global-search-clear') as HTMLElement | null;
        expect(clearBtn).not.toBeNull();
        clearBtn!.click();
        expect(modal.overlayEl.querySelector('#codex-global-results')).toBeNull();
    });

    it('lets players bookmark factions, units, and mythical artifacts and jump back via the Bookmarks tab', () => {
        const modal = new CodexModal({
            audio: { playUIClick: vi.fn() } as any,
            playerFaction: 'Humans',
        });
        modal.open();

        // Bookmarks tab starts empty
        const bookmarksTab = modal.overlayEl.querySelector('[data-codex-tab="bookmarks"]') as HTMLElement | null;
        expect(bookmarksTab).not.toBeNull();
        bookmarksTab!.click();
        expect(modal.overlayEl.querySelector('#codex-bookmarks-empty')).not.toBeNull();
        expect(modal.overlayEl.textContent).toContain('No Saved Bookmarks Yet');

        // Bookmark a Faction Chronicle (Iron Concord)
        const factionsTab = modal.overlayEl.querySelector('[data-codex-tab="factions"]') as HTMLElement | null;
        factionsTab!.click();
        const factionBookmarkBtn = modal.overlayEl.querySelector(
            '[data-codex-bookmark-toggle="faction:Humans"]',
        ) as HTMLElement | null;
        expect(factionBookmarkBtn).not.toBeNull();
        expect(factionBookmarkBtn!.getAttribute('aria-pressed')).toBe('false');
        factionBookmarkBtn!.click();

        // Rail badge and active button state appear immediately
        expect(
            modal.overlayEl.querySelector('[data-codex-bookmark-toggle="faction:Humans"]')?.getAttribute('aria-pressed'),
        ).toBe('true');
        expect(modal.overlayEl.querySelector('[data-bookmarked-badge="faction:Humans"]')).not.toBeNull();

        // Bookmark a Unit Dossier (default selected unit)
        const unitsTab = modal.overlayEl.querySelector('[data-codex-tab="units"]') as HTMLElement | null;
        unitsTab!.click();
        const unitBookmarkBtn = modal.overlayEl.querySelector(
            '[data-codex-bookmark-toggle="unit:fighter"]',
        ) as HTMLElement | null;
        expect(unitBookmarkBtn).not.toBeNull();
        unitBookmarkBtn!.click();
        expect(modal.overlayEl.querySelector('[data-bookmarked-badge="unit:fighter"]')).not.toBeNull();

        // Bookmark a discovered Legendary Artifact (orb_elements) and a sealed artifact clue (artifact_flamebringer)
        const artifactsTab = modal.overlayEl.querySelector('[data-codex-tab="artifacts"]') as HTMLElement | null;
        artifactsTab!.click();
        const orbBtn = modal.overlayEl.querySelector('[data-codex-artifact="orb_elements"]') as HTMLElement | null;
        expect(orbBtn).not.toBeNull();
        orbBtn!.click();
        const orbBookmarkBtn = modal.overlayEl.querySelector(
            '[data-codex-bookmark-toggle="artifact:orb_elements"]',
        ) as HTMLElement | null;
        expect(orbBookmarkBtn).not.toBeNull();
        orbBookmarkBtn!.click();

        const sealedBtn = modal.overlayEl.querySelector(
            '[data-codex-artifact="artifact_flamebringer"]',
        ) as HTMLElement | null;
        sealedBtn!.click();
        const sealedBookmarkBtn = modal.overlayEl.querySelector(
            '[data-codex-bookmark-toggle="artifact:artifact_flamebringer"]',
        ) as HTMLElement | null;
        expect(sealedBookmarkBtn).not.toBeNull();
        sealedBookmarkBtn!.click();

        // Open Bookmarks tab and verify all 4 saved entries appear without spoiling Flamebringer's name
        const refreshedBookmarksTab = modal.overlayEl.querySelector(
            '[data-codex-tab="bookmarks"]',
        ) as HTMLElement | null;
        refreshedBookmarksTab!.click();
        expect(modal.overlayEl.querySelector('#codex-bookmarks-list')).not.toBeNull();
        expect(modal.overlayEl.querySelectorAll('[data-bookmark-card]').length).toBe(4);
        expect(modal.overlayEl.textContent).toContain('Iron Concord');
        expect(modal.overlayEl.textContent).toContain('Iron Concord Footman');
        expect(modal.overlayEl.textContent).toContain('Orb of Elements');
        expect(modal.overlayEl.textContent).toContain('Sealed Relic');
        expect(modal.overlayEl.textContent).not.toContain('Flamebringer');

        // Filter bookmarks to Artifacts only
        const artifactFilter = modal.overlayEl.querySelector('[data-bookmark-filter="artifact"]') as HTMLElement | null;
        expect(artifactFilter).not.toBeNull();
        artifactFilter!.click();
        expect(modal.overlayEl.querySelectorAll('[data-bookmark-card]').length).toBe(2);

        // Clicking a bookmarked artifact jumps directly into its Mythical Artifacts dossier
        const openOrbBtn = modal.overlayEl.querySelector(
            '[data-open-bookmark="artifact:orb_elements"]',
        ) as HTMLElement | null;
        expect(openOrbBtn).not.toBeNull();
        openOrbBtn!.click();
        expect(modal.overlayEl.textContent).toContain('Orb of Elements');
        expect(modal.overlayEl.textContent).toContain('Archival Chronicle');

        // Return to Bookmarks tab, remove one entry, then Clear All
        (modal.overlayEl.querySelector('[data-codex-tab="bookmarks"]') as HTMLElement).click();
        const removeOrbBtn = modal.overlayEl.querySelector(
            '[data-remove-bookmark="artifact:orb_elements"]',
        ) as HTMLElement | null;
        expect(removeOrbBtn).not.toBeNull();
        removeOrbBtn!.click();
        expect(modal.overlayEl.querySelector('[data-bookmark-card="artifact:orb_elements"]')).toBeNull();

        const clearAllBtn = modal.overlayEl.querySelector('#codex-clear-bookmarks-btn') as HTMLElement | null;
        expect(clearAllBtn).not.toBeNull();
        clearAllBtn!.click();
        expect(modal.overlayEl.querySelector('#codex-bookmarks-empty')).not.toBeNull();
        expect(readCodexBookmarks()).toEqual([]);
    });

    it('computes 3D perspective tilt angles and drives mouse-tilt + particle shimmer on active mythical artifact cards', () => {
        // Pure tilt math: center = 0 deg, top-right = +rotateX / +rotateY, bottom-left = -rotateX / -rotateY
        const rect = { left: 100, top: 50, width: 400, height: 200 };
        const center = computeCardTiltMetrics(300, 150, rect, 10);
        expect(center.rotateX).toBe(0);
        expect(center.rotateY).toBe(0);
        expect(center.glareX).toBe(50);
        expect(center.glareY).toBe(50);

        const topRight = computeCardTiltMetrics(500, 50, rect, 10);
        expect(topRight.rotateX).toBe(10);
        expect(topRight.rotateY).toBe(10);
        expect(topRight.glareX).toBe(100);
        expect(topRight.glareY).toBe(0);

        const bottomLeft = computeCardTiltMetrics(100, 250, rect, 10);
        expect(bottomLeft.rotateX).toBe(-10);
        expect(bottomLeft.rotateY).toBe(-10);

        // Zero-size rect safely neutralizes tilt
        expect(computeCardTiltMetrics(50, 50, { left: 0, top: 0, width: 0, height: 0 }, 10)).toEqual({
            normX: 0,
            normY: 0,
            rotateX: 0,
            rotateY: 0,
            glareX: 50,
            glareY: 50,
        });

        const modal = new CodexModal({
            audio: { playUIClick: vi.fn() } as any,
            playerFaction: 'Humans',
        });
        modal.open({ tab: 'artifacts', artifactSubTab: 'legendary' });

        // Select discovered starter Legendary artifact (orb_elements)
        const orbBtn = modal.overlayEl.querySelector('[data-codex-artifact="orb_elements"]') as HTMLElement | null;
        expect(orbBtn).not.toBeNull();
        orbBtn!.click();

        const activeCard = modal.overlayEl.querySelector(
            '[data-active-artifact-card="orb_elements"]',
        ) as unknown as FakeElement | null;
        expect(activeCard).not.toBeNull();
        expect(activeCard!.getAttribute('data-artifact-tilt')).toBe('true');
        expect(activeCard!.querySelector('.cdx-artifact-glare')).not.toBeNull();
        expect(activeCard!.querySelectorAll('.cdx-particle').length).toBeGreaterThanOrEqual(8);

        // Dispatch mousemove near top-right of the active artifact card (fallback rect 400x180)
        activeCard!.dispatchEvent('mousemove', { clientX: 380, clientY: 18 });
        expect(activeCard!.classList.contains('is-tilting')).toBe(true);
        expect(Number(activeCard!.getAttribute('data-tilt-rx'))).toBeGreaterThan(0);
        expect(Number(activeCard!.getAttribute('data-tilt-ry'))).toBeGreaterThan(0);
        expect(activeCard!.querySelectorAll('.cdx-hover-spark').length).toBeGreaterThanOrEqual(1);

        // Dispatch mouseleave smoothly resets tilt back to 0 deg
        activeCard!.dispatchEvent('mouseleave');
        expect(activeCard!.classList.contains('is-tilting')).toBe(false);
        expect(activeCard!.getAttribute('data-tilt-rx')).toBe('0');
        expect(activeCard!.getAttribute('data-tilt-ry')).toBe('0');

        // Sealed (undiscovered) artifact remains flat without active tilt card
        const sealedBtn = modal.overlayEl.querySelector(
            '[data-codex-artifact="artifact_flamebringer"]',
        ) as HTMLElement | null;
        sealedBtn!.click();
        expect(modal.overlayEl.querySelector('[data-active-artifact-card]')).toBeNull();
    });

    it('plays ambient fantasy soundscape and voice page-turning cues when browsing the Codex and supports muting', () => {
        // Verify Award, Volume2, and Bookmark icons are registered in ALL_ICONS
        expect(ALL_ICONS).toHaveProperty('Award');
        expect(ALL_ICONS).toHaveProperty('Volume2');
        expect(ALL_ICONS).toHaveProperty('Bookmark');

        // Verify voice phrase formatting and faction voice profiles
        expect(buildCodexVoicePhrase('Iron Concord', 'faction')).toBe('Chronicle of Iron Concord.');
        expect(buildCodexVoicePhrase('Orb of Elements', 'artifact_legendary')).toBe('Legendary relic: Orb of Elements.');
        expect(buildCodexVoicePhrase('Secret Name', 'artifact_sealed')).toBe('A sealed relic awaits discovery.');
        expect(getCodexVoiceProfile('faction', 'Undead').pitch).toBeLessThan(
            getCodexVoiceProfile('faction', 'NightElves').pitch,
        );

        const spokenUtterances: string[] = [];
        const cancelMock = vi.fn();
        const speakMock = vi.fn((u: { text?: string }) => {
            spokenUtterances.push(String(u.text || ''));
        });

        vi.stubGlobal(
            'SpeechSynthesisUtterance',
            class FakeUtterance {
                public text: string;
                public pitch = 1;
                public rate = 1;
                public volume = 1;
                public voice: unknown = null;
                constructor(text: string) {
                    this.text = text;
                }
            },
        );

        const audioEngine = new CodexAudioEngine({
            contextProvider: () => null,
            speechProvider: () => ({
                cancel: cancelMock,
                speak: speakMock,
                getVoices: () => [],
            } as unknown as SpeechSynthesis),
        });

        const modal = new CodexModal(
            {
                audio: { playUIClick: vi.fn(), masterVolume: 1, sfxVolume: 1, musicVolume: 1 } as any,
                playerFaction: 'Humans',
            },
            undefined,
            audioEngine,
        );

        // Opening Codex starts ambient fantasy soundscape and speaks opening faction cue
        expect(audioEngine.isAmbientActive()).toBe(false);
        modal.open();
        expect(audioEngine.isAmbientActive()).toBe(true);
        expect(audioEngine.lastVoiceCue?.phrase).toBe('Chronicle of Iron Concord.');
        expect(speakMock).toHaveBeenCalled();

        // Switching to a different faction triggers page-turn SFX + voice cue
        const turnsBefore = audioEngine.pageTurnCount;
        const undeadBtn = modal.overlayEl.querySelector('[data-codex-faction="Undead"]') as HTMLElement | null;
        undeadBtn!.click();
        expect(audioEngine.pageTurnCount).toBe(turnsBefore + 1);
        expect(audioEngine.lastVoiceCue?.phrase).toBe('Chronicle of Pale Dominion.');
        expect(audioEngine.lastVoiceCue?.factionId).toBe('Undead');

        // Switching to Artifacts tab and clicking a discovered vs sealed relic triggers relic chimes & safe voice cues
        const artifactsTab = modal.overlayEl.querySelector('[data-codex-tab="artifacts"]') as HTMLElement | null;
        artifactsTab!.click();
        const chimesBefore = audioEngine.artifactChimeCount;
        const orbBtn = modal.overlayEl.querySelector('[data-codex-artifact="orb_elements"]') as HTMLElement | null;
        orbBtn!.click();
        expect(audioEngine.artifactChimeCount).toBe(chimesBefore + 1);
        expect(audioEngine.lastVoiceCue?.phrase).toBe('Legendary relic: Orb of Elements.');

        const sealedBtn = modal.overlayEl.querySelector(
            '[data-codex-artifact="artifact_flamebringer"]',
        ) as HTMLElement | null;
        sealedBtn!.click();
        expect(audioEngine.lastVoiceCue?.phrase).toBe('A sealed relic awaits discovery.');

        // Header audio toggle mutes ambience & voice cues and persists preference
        const audioToggle = modal.overlayEl.querySelector('#codex-audio-toggle') as HTMLElement | null;
        expect(audioToggle).not.toBeNull();
        expect(audioToggle!.getAttribute('aria-pressed')).toBe('true');
        audioToggle!.click();
        expect(audioEngine.isMuted()).toBe(true);
        expect(audioEngine.isAmbientActive()).toBe(false);
        expect(localStorage.getItem(CODEX_AUDIO_MUTED_KEY)).toBe('true');
        expect(audioToggle!.getAttribute('aria-pressed')).toBe('false');

        // Unmuting while open restarts ambient soundscape
        audioToggle!.click();
        expect(audioEngine.isMuted()).toBe(false);
        expect(audioEngine.isAmbientActive()).toBe(true);
        expect(localStorage.getItem(CODEX_AUDIO_MUTED_KEY)).toBe('false');

        // Closing stops ambient soundscape and cancels active speech
        modal.close();
        expect(audioEngine.isAmbientActive()).toBe(false);
        expect(cancelMock).toHaveBeenCalled();
    });
});
