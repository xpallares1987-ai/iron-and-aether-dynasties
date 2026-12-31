import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    ACHIEVEMENT_CATALOG,
    ACHIEVEMENT_BY_ID,
    resolveValorRank,
} from '../AchievementCatalog';
import { CAREER_STATS_STORAGE_SLOT } from '../CareerProgressStore';
import {
    AchievementManager,
    ACHIEVEMENTS_STORAGE_SLOT,
    collectAchievementMetrics,
} from '../AchievementManager';
import { AchievementToastHUD } from '../../ui/hud/AchievementToastHUD';
import { ALL_ICONS } from '../../ui/IconHelper';

import {
    FakeElement,
    createFakeDocument as makeFakeDocument,
    createFakeStorage as makeFakeStorage,
} from '../../test-utils/fakeDom';

function kebabToPascal(name: string): string {
    return name
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

describe('In-Game Achievement Toast Notification System', () => {
    const origDocument = globalThis.document;
    const origStorage = globalThis.localStorage;

    beforeEach(() => {
        vi.useFakeTimers();
        (globalThis as any).localStorage = makeFakeStorage();
    });

    afterEach(() => {
        vi.useRealTimers();
        (globalThis as any).document = origDocument;
        (globalThis as any).localStorage = origStorage;
    });

    it('registers every achievement icon in IconHelper ALL_ICONS to prevent missing-icon warnings', () => {
        const iconKeys = new Set(Object.keys(ALL_ICONS));
        for (const def of ACHIEVEMENT_CATALOG) {
            const pascal = kebabToPascal(def.icon);
            expect(iconKeys.has(pascal), `Missing icon "${def.icon}" (${pascal}) in ALL_ICONS`).toBe(true);
        }
    });

    it('triggers milestones at 100 kills and 1,000 gold without duplicate firing', () => {
        const mgr = new AchievementManager({ persist: true });
        const emitted: string[] = [];
        mgr.onUnlock((def) => emitted.push(def.id));

        // Below 100 kills and 1,000 gold: only First Blood + Battle Hardened unlock
        const early = mgr.evaluate({
            killsBlue: 30,
            resources: 500,
            gameTime: 65,
        });
        expect(early.map((a) => a.id)).toEqual(['first_blood', 'battle_hardened']);
        expect(mgr.isUnlocked('centurion')).toBe(false);
        expect(mgr.isUnlocked('royal_treasury')).toBe(false);

        // Reaching 100 kills and 1,000 gold unlocks Centurion and Royal Treasury
        const milestones = mgr.evaluate({
            killsBlue: 100,
            resources: 1000,
            gameTime: 240,
        });
        expect(milestones.map((a) => a.id)).toEqual(['centurion', 'royal_treasury']);
        expect(mgr.isUnlocked('centurion')).toBe(true);
        expect(mgr.isUnlocked('royal_treasury')).toBe(true);
        expect(emitted).toEqual(['first_blood', 'battle_hardened', 'centurion', 'royal_treasury']);

        // Re-evaluating at same or higher values does not re-trigger unlocked milestones
        const repeat = mgr.evaluate({
            killsBlue: 125,
            resources: 1200,
            gameTime: 280,
        });
        expect(repeat).toHaveLength(0);

        // Reloading from localStorage preserves unlocked state
        const reloaded = new AchievementManager({ persist: true });
        expect(reloaded.isUnlocked('centurion')).toBe(true);
        expect(reloaded.isUnlocked('royal_treasury')).toBe(true);
        expect(reloaded.getProgress().unlocked).toBe(4);
    });

    it('reads local player 2 stats and multi-domain manager metrics accurately', () => {
        const metrics = collectAchievementMetrics({
            localPlayerIndex: 1,
            killsBlue: 5,
            killsRed: 112,
            resources: 100,
            aiResources: 1450,
            aiWood: 1050,
            aiStone: 820,
            favor: 350,
            gameTime: 410,
            ageManager: { getCurrentAge: () => 3 },
            tradeManager: { getActiveRouteCount: () => 3 },
            navalManager: { getNavalSummary: () => ({ totalShips: 6 }) },
            combatManager: {
                getAerialSummary: () => ({ skyCitadelCount: 1 }),
                getCovertOpsSummary: () => ({ infiltratorCount: 2, saboteurCount: 1 }),
            },
            castleManager: { getStrongholdSummary: () => ({ popularity: 94 }) },
            boonManager: { getBoonSummary: () => ({ totalStacks: 3 }) },
        });

        expect(metrics.kills).toBe(112);
        expect(metrics.gold).toBe(1450);

        const mgr = new AchievementManager({ persist: false });
        const unlocked = mgr.evaluateMetrics(metrics).map((a) => a.id);
        expect(unlocked).toContain('centurion');
        expect(unlocked).toContain('royal_treasury');
        expect(unlocked).toContain('timber_baron');
        expect(unlocked).toContain('master_mason');
        expect(unlocked).toContain('merchant_prince');
        expect(unlocked).toContain('imperial_ascension');
        expect(unlocked).toContain('armada_commander');
        expect(unlocked).toContain('sky_sovereign');
        expect(unlocked).toContain('shadow_broker');
        expect(unlocked).toContain('beloved_sovereign');
        expect(unlocked).toContain('chosen_of_the_stars');
        expect(unlocked).toContain('relic_conduit');
    });

    it('recovers cleanly from corrupt localStorage data and supports resetProgress', () => {
        localStorage.setItem(ACHIEVEMENTS_STORAGE_SLOT, '{broken_json');
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const mgr = new AchievementManager({ persist: true });
        expect(mgr.getProgress().unlocked).toBe(0);
        warnSpy.mockRestore();

        mgr.unlock('centurion', 180);
        expect(mgr.isUnlocked('centurion')).toBe(true);
        mgr.resetProgress();
        expect(mgr.isUnlocked('centurion')).toBe(false);
        expect(localStorage.getItem(ACHIEVEMENTS_STORAGE_SLOT)).toBeNull();
    });

    it('AchievementToastHUD queues overflow, pauses on hover, supports click-to-dismiss, and auto-expires', () => {
        const { doc, body } = makeFakeDocument();
        (globalThis as any).document = doc;

        const shown: string[] = [];
        const dismissed: string[] = [];
        const hud = new AchievementToastHUD({
            mountTo: body as unknown as HTMLElement,
            maxVisible: 2,
            displayDurationMs: 3000,
            exitDurationMs: 200,
            onShow: (a) => shown.push(a.id),
            onDismiss: (id) => dismissed.push(id),
        });

        const firstBlood = ACHIEVEMENT_BY_ID.get('first_blood')!;
        const centurion = ACHIEVEMENT_BY_ID.get('centurion')!;
        const royalTreasury = ACHIEVEMENT_BY_ID.get('royal_treasury')!;

        hud.push(firstBlood);
        hud.push(centurion);
        hud.push(royalTreasury); // queued because maxVisible is 2

        expect(hud.getActiveIds()).toEqual(['first_blood', 'centurion']);
        expect(hud.getQueuedCount()).toBe(1);
        expect(shown).toEqual(['first_blood', 'centurion']);

        const root = hud.root as unknown as FakeElement;
        const centurionCard = root.findByAttr('data-atoast-id', 'centurion')!;
        expect(centurionCard.textContent).toContain('Centurion');
        expect(centurionCard.textContent).toContain('100 Kills');

        // Hover centurion to pause its auto-dismiss timer
        centurionCard.dispatch('mouseenter');
        expect(centurionCard.classList.contains('is-paused')).toBe(true);

        // Dismiss first_blood via close button -> promotes queued royal_treasury after exit
        root.findByAttr('data-atoast-dismiss', 'first_blood')!.click();
        vi.advanceTimersByTime(200);
        expect(dismissed).toContain('first_blood');
        expect(hud.getActiveIds()).toEqual(['centurion', 'royal_treasury']);
        expect(hud.getQueuedCount()).toBe(0);

        // Advance past displayDurationMs: centurion stays visible because hovered, royal_treasury auto-dismisses
        vi.advanceTimersByTime(3250);
        expect(hud.getActiveIds()).toEqual(['centurion']);

        // Unhover centurion -> resumes countdown and dismisses
        centurionCard.dispatch('mouseleave');
        expect(centurionCard.classList.contains('is-paused')).toBe(false);
        vi.advanceTimersByTime(3300);
        expect(hud.getActiveCount()).toBe(0);

        hud.destroy();
    });

    it('tracks career peaks, Valor ranks, match results, and equippable Commander Titles across reloads', () => {
        const mgr = new AchievementManager({ persist: true });

        // Initial Valor summary starts at rank 0 (Iron Squire)
        const initialValor = mgr.getValorSummary();
        expect(initialValor.valorPoints).toBe(0);
        expect(initialValor.rank.label).toBe('Iron Squire');
        expect(initialValor.nextRank?.label).toBe('Banner Vanguard');
        expect(initialValor.equippedTitleAchievementId).toBeNull();
        expect(initialValor.equippedTitle).toBe('Iron Squire');

        // Cannot equip a title before unlocking its achievement
        expect(mgr.equipTitle('centurion')).toBe(false);

        // Partial progress updates career peak stats without unlocking Centurion yet
        mgr.evaluate({ killsBlue: 65, resources: 640, gameTime: 140 });
        expect(mgr.getCareerStats().peakKills).toBe(65);
        expect(mgr.getCareerStats().peakGold).toBe(640);

        const partialList = mgr.getAchievementProgressList();
        const centurionEntry = partialList.find((e) => e.definition.id === 'centurion')!;
        expect(centurionEntry.unlocked).toBe(false);
        expect(centurionEntry.currentValue).toBe(65);
        expect(centurionEntry.targetValue).toBe(100);
        expect(centurionEntry.percent).toBe(65);

        // Unlock First Blood (10) + Battle Hardened (25) + Centurion (50) + Royal Treasury (50) = 135 Valor
        mgr.evaluate({ killsBlue: 100, resources: 1000, gameTime: 260 });
        const valorAfterMilestones = mgr.getValorSummary();
        expect(valorAfterMilestones.valorPoints).toBe(135);
        expect(valorAfterMilestones.rank.label).toBe('Banner Vanguard');
        expect(resolveValorRank(650).current.label).toBe('Ascendant Paragon');

        // Equip unlocked title and record match result
        expect(mgr.equipTitle('centurion')).toBe(true);
        expect(mgr.getValorSummary().equippedTitle).toBe('Centurion of Iron');
        expect(mgr.getValorSummary().equippedTitleAchievementId).toBe('centurion');

        mgr.recordMatchResult({ kills: 118, gold: 1350, victory: true });
        const stats = mgr.getCareerStats();
        expect(stats.matchesCompleted).toBe(1);
        expect(stats.victories).toBe(1);
        expect(stats.lifetimeKills).toBe(118);
        expect(stats.peakKills).toBe(118);
        expect(stats.peakGold).toBe(1350);

        // Reload from storage preserves peaks, match counts, and equipped title
        const reloaded = new AchievementManager({ persist: true });
        expect(reloaded.getCareerStats().victories).toBe(1);
        expect(reloaded.getCareerStats().peakKills).toBe(118);
        expect(reloaded.getValorSummary().equippedTitle).toBe('Centurion of Iron');

        // Reset clears both achievements and career storage
        reloaded.resetProgress();
        expect(localStorage.getItem(CAREER_STATS_STORAGE_SLOT)).toBeNull();
        expect(reloaded.getCareerStats().matchesCompleted).toBe(0);
        expect(reloaded.getValorSummary().equippedTitleAchievementId).toBeNull();
    });

    it('AchievementToastHUD supports click-to-inspect via onSelect without firing on dismiss button click', () => {
        const { doc, body } = makeFakeDocument();
        (globalThis as any).document = doc;

        const selected: string[] = [];
        const hud = new AchievementToastHUD({
            mountTo: body as unknown as HTMLElement,
            onSelect: (a) => selected.push(a.id),
        });

        const centurion = ACHIEVEMENT_BY_ID.get('centurion')!;
        const royalTreasury = ACHIEVEMENT_BY_ID.get('royal_treasury')!;
        hud.push(centurion);
        hud.push(royalTreasury);

        const root = hud.root as unknown as FakeElement;
        const centurionCard = root.findByAttr('data-atoast-id', 'centurion')!;
        expect(centurionCard.classList.contains('is-clickable')).toBe(true);

        // Clicking the card fires onSelect and dismisses the toast
        centurionCard.click();
        expect(selected).toEqual(['centurion']);

        // Clicking the dismiss button on royal_treasury does NOT fire onSelect
        root.findByAttr('data-atoast-dismiss', 'royal_treasury')!.click();
        expect(selected).toEqual(['centurion']);

        hud.destroy();
    });
});
