import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
    ActiveEntities,
    AutoCastAbility,
    AutoCastState,
    Combat,
    ComponentMask,
    Faction,
    HeroCooldowns,
    HeroProgression,
    Masks,
    Selected,
    Transform,
    UnitLayer,
    UnitType,
    WorldBossSlayerBuff,
    WorldBossState,
} from '../../ecs/Components';
import {
    HeroCommandBarHUD,
    collectHeroCommandBarSnapshot,
    type HeroCommandBarGameAdapter,
} from '../hud/HeroCommandBarHUD';
import type { FallenHeroData } from '../../managers/HeroManager';

class FakeElement {
    public tagName: string;
    public id: string = '';
    public className: string = '';
    public title: string = '';
    public textContent: string = '';
    public disabled: boolean = false;
    public children: FakeElement[] = [];
    public attributes: Record<string, string> = {};
    public listeners: Record<string, Array<(ev?: any) => void>> = {};
    public style: Record<string, string> = { cssText: '' };
    public parent: FakeElement | null = null;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    public classList = {
        add: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.add(c);
            this.className = Array.from(set).join(' ');
        },
        remove: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            for (const c of cls) set.delete(c);
            this.className = Array.from(set).join(' ');
        },
        toggle: (cls: string, force?: boolean) => {
            const has = this.classList.contains(cls);
            const next = force === undefined ? !has : force;
            if (next) this.classList.add(cls);
            else this.classList.remove(cls);
            return next;
        },
        contains: (cls: string) => this.className.split(/\s+/).includes(cls),
    };

    public appendChild(child: FakeElement | { nodeValue?: string }): any {
        if (child instanceof FakeElement) {
            child.parent = this;
            this.children.push(child);
        } else if (child && typeof child.nodeValue === 'string') {
            this.textContent += child.nodeValue;
        }
        return child;
    }

    public replaceChildren(...nodes: any[]): void {
        this.children = [];
        this.textContent = '';
        for (const n of nodes) this.appendChild(n);
    }

    public setAttribute(k: string, v: string): void {
        this.attributes[k] = v;
    }

    public getAttribute(k: string): string | null {
        return this.attributes[k] ?? null;
    }

    public addEventListener(evt: string, fn: (ev?: any) => void): void {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(fn);
    }

    public click(): void {
        for (const fn of this.listeners['click'] || []) {
            fn({ stopPropagation: () => {}, preventDefault: () => {} });
        }
    }

    public trigger(evt: string): void {
        for (const fn of this.listeners[evt] || []) {
            fn({ stopPropagation: () => {}, preventDefault: () => {} });
        }
    }

    public querySelectorAll(_selector: string): FakeElement[] {
        return [];
    }

    public remove(): void {
        if (this.parent) {
            this.parent.children = this.parent.children.filter((c) => c !== this);
            this.parent = null;
        }
    }

    public collectText(): string {
        return [this.textContent, ...this.children.map((c) => c.collectText())].filter(Boolean).join(' ');
    }

    public findAll(pred: (el: FakeElement) => boolean): FakeElement[] {
        const res: FakeElement[] = [];
        if (pred(this)) res.push(this);
        for (const c of this.children) res.push(...c.findAll(pred));
        return res;
    }
}

function resetState(): void {
    while (ActiveEntities.count > 0) {
        const id = ActiveEntities.dense[ActiveEntities.count - 1];
        Masks[id] = 0;
        Selected[id] = 0;
        WorldBossState.isWorldBoss[id] = 0;
        WorldBossState.telegraphTimer[id] = 0;
        WorldBossState.phase[id] = 1;
        WorldBossState.isEnraged[id] = 0;
        WorldBossState.transitionTimer[id] = 0;
        ActiveEntities.remove(id);
    }
    WorldBossSlayerBuff.playerSlayerTimer = 0;
    WorldBossSlayerBuff.aiSlayerTimer = 0;
}

describe('HeroCommandBarHUD & World Boss Telegraph Banner', () => {
    const origDoc = (globalThis as any).document;
    let body: FakeElement;

    beforeEach(() => {
        resetState();
        body = new FakeElement('body');
        (globalThis as any).document = {
            body,
            createElement: (tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => ({ nodeValue: text }),
        };
    });

    afterEach(() => {
        (globalThis as any).document = origDoc;
    });

    function createAdapter(
        heroIds: number[],
        fallen: FallenHeroData[] = [],
        inventory: Array<any> = [null, null, null, null, null, null],
    ): HeroCommandBarGameAdapter {
        return {
            localPlayerIndex: 0,
            currentViewLayer: 0,
            heroManager: {
                getHeroesByFaction: () => heroIds,
                getFallenHeroes: () => fallen,
                getHeroName: (t) => (t === 21 ? 'Paladin (Aldric)' : 'King (Lord Halric)'),
                getAscendancyTitle: () => '',
                getInventory: () => inventory,
            },
        };
    }

    it('hides hero bar and boss banner when no heroes or world bosses are present', () => {
        const hud = new HeroCommandBarHUD({ container: body as any });
        hud.setVisible(true);
        hud.update(createAdapter([]));

        expect(hud.getElement().classList.contains('hidden')).toBe(true);
        expect(hud.getBossElement().classList.contains('hidden')).toBe(true);
    });

    it('renders 4-skill cards, inline + upgrades, cooldowns, Level 6 ascendancy picker, and routes all callbacks cleanly', () => {
        const paladinId = 50;
        ActiveEntities.add(paladinId);
        Masks[paladinId] = ComponentMask.Transform | ComponentMask.Combat | ComponentMask.Hero;
        UnitType[paladinId] = 21; // Paladin
        Faction[paladinId] = 0;
        Selected[paladinId] = 1;
        Combat.hp[paladinId] = 620;
        Combat.maxHp[paladinId] = 800;
        HeroProgression.level[paladinId] = 6;
        HeroProgression.xp[paladinId] = 1000;
        HeroProgression.maxXp[paladinId] = 2000;
        HeroProgression.skillPoints[paladinId] = 2;
        HeroProgression.skill1Rank[paladinId] = 2;
        HeroProgression.skill2Rank[paladinId] = 1;
        HeroProgression.skill3Rank[paladinId] = 1;
        HeroProgression.ultimateRank[paladinId] = 0;
        HeroProgression.ascendancyPath[paladinId] = 0;
        HeroProgression.isMythicAscended[paladinId] = 0;
        HeroCooldowns.heal[paladinId] = 0;
        HeroCooldowns.smite[paladinId] = 6.4;
        AutoCastState.flags[paladinId] = AutoCastAbility.HolyLight;

        const events: string[] = [];
        const hud = new HeroCommandBarHUD({
            container: body as any,
            onCastAbility: (id, ab) => events.push(`cast:${id}:${ab}`),
            onLearnSkill: (id, idx) => events.push(`learn:${id}:${idx}`),
            onToggleAutoCast: (id, flag) => events.push(`autocast:${id}:${flag}`),
            onChooseAscendancy: (id, path) => events.push(`ascend:${id}:${path}`),
            onUseItem: (id, slot) => events.push(`useItem:${id}:${slot}`),
            onDropItem: (id, slot) => events.push(`dropItem:${id}:${slot}`),
            onOpenHeroSheet: (id) => events.push(`sheet:${id}`),
        });

        const adapter = createAdapter(
            [paladinId],
            [{
                id: 'fallen_1',
                heroType: 15,
                heroName: 'King (Lord Halric)',
                faction: 0,
                level: 4,
                xp: 0,
                maxXp: 500,
                skillPoints: 0,
                skill1Rank: 2,
                skill2Rank: 1,
                skill3Rank: 1,
                ultimateRank: 0,
                ascendancyPath: 0,
                bonusDamage: 0,
                bonusArmor: 0,
                bonusHp: 0,
                bonusSpeed: 0,
                inventory: [],
                deathTime: 100,
                isReviving: true,
                reviveProgress: 0.5,
                reviveDuration: 20,
                altarId: 1,
            }],
            [{ itemId: 'potion_health', charges: 2, cooldownTimer: 0 }, null, null, null, null, null],
        );

        hud.setVisible(true);
        hud.update(adapter);

        const root = hud.getElement() as unknown as FakeElement;
        expect(root.classList.contains('hidden')).toBe(false);
        const text = root.collectText();
        expect(text).toContain('Paladin');
        expect(text).toContain('6.4s');
        expect(text).toContain('Lv 6 Ascendancy Ready');
        expect(text).toContain('Crusader');
        expect(text).toContain('Inquisitor');
        expect(text).toContain('10s'); // fallen hero revive countdown

        // Click Q skill (Heal) -> cast
        const qBtn = root.findAll((el) => el.attributes['data-ability'] === 'Heal')[0];
        expect(qBtn).toBeDefined();
        qBtn.click();
        qBtn.trigger('contextmenu');

        // Click inline + upgrade button on Ultimate (skillIdx 4)
        const ultUpgradeBtn = root.findAll((el) => el.attributes['data-upgrade-skill'] === '4')[0];
        expect(ultUpgradeBtn).toBeDefined();
        ultUpgradeBtn.click();

        // Click Crusader ascendancy quick-pick
        const ascBtn = root.findAll((el) => el.attributes['data-ascendancy-path'] === '1')[0];
        expect(ascBtn).toBeDefined();
        ascBtn.click();

        // Left-click & right-click item slot 0
        const itemBtn = root.findAll((el) => el.attributes['data-item-slot'] === '0')[0];
        expect(itemBtn).toBeDefined();
        itemBtn.click();
        itemBtn.trigger('contextmenu');

        // Open Talents Sheet
        const sheetBtn = root.findAll((el) => el.classList.contains('hcb-sheet-btn'))[0];
        sheetBtn.click();

        expect(events).toEqual([
            `cast:${paladinId}:Heal`,
            `autocast:${paladinId}:${AutoCastAbility.HolyLight}`,
            `learn:${paladinId}:4`,
            `ascend:${paladinId}:1`,
            `useItem:${paladinId}:0`,
            `dropItem:${paladinId}:0`,
            `sheet:${paladinId}`,
        ]);

        // Snapshot helper sanity check
        const snap = collectHeroCommandBarSnapshot(adapter);
        expect(snap.activeHeroId).toBe(paladinId);
        expect(snap.fallenHeroes).toHaveLength(1);
    });

    it('renders World Boss Encounter Banner with live telegraph alert and Slayer Buff countdown', () => {
        const bossId = 60;
        ActiveEntities.add(bossId);
        Masks[bossId] = ComponentMask.Transform | ComponentMask.Combat;
        UnitType[bossId] = 155; // Pyre-Lord Ignis
        UnitLayer[bossId] = 0;
        Transform.x[bossId] = 900;
        Transform.y[bossId] = 750;
        Combat.maxHp[bossId] = 3000;
        Combat.hp[bossId] = 850;
        WorldBossState.isWorldBoss[bossId] = 1;
        WorldBossState.phase[bossId] = 3;
        WorldBossState.isEnraged[bossId] = 1;
        WorldBossState.telegraphTimer[bossId] = 0.8;
        WorldBossState.telegraphRadius[bossId] = 138;
        WorldBossSlayerBuff.playerSlayerTimer = 75;

        let focusedBossId = -1;
        const hud = new HeroCommandBarHUD({
            container: body as any,
            onFocusBoss: (b) => { focusedBossId = b.entityId; },
        });
        hud.setVisible(true);
        hud.update(createAdapter([]));

        const bossEl = hud.getBossElement() as unknown as FakeElement;
        expect(bossEl.classList.contains('hidden')).toBe(false);
        const text = bossEl.collectText();
        expect(text).toContain('Pyre-Lord Ignis');
        expect(text).toContain('INCOMING: Cataclysm Breath');
        expect(text).toContain('0.8s');
        expect(text).toContain('World Boss Slayer Active');

        const focusBtn = bossEl.findAll((el) => el.classList.contains('wbh-focus-btn'))[0];
        focusBtn.click();
        expect(focusedBossId).toBe(bossId);
    });
});
