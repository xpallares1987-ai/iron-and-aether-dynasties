import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';
import { UNIT_PORTRAITS } from '../UIConstants';
import { ITEM_DATABASE } from '../../items/ItemDatabase';
import {
    Combat,
    HeroProgression,
    Selected,
    Transform,
    UnitType,
} from '../../ecs/Components';
import type { InventorySlot } from '../../ecs/Components';
import type { FallenHeroData } from '../../managers/HeroManager';
import {
    getHeroSkillCatalog,
    getHeroSkillStates,
    type HeroAscendancyOption,
    type HeroSkillRuntimeState,
} from '../../heroes/HeroSkillCatalog';
import {
    collectActiveBossEncounters,
    type BossEncounterHudState,
    type BossEncounterSnapshot,
} from '../../combat/BossTelegraphs';
import type { HeroAbilityName } from '../../config/CommandAllowlists';

export interface HeroCommandBarGameAdapter {
    localPlayerIndex: number;
    currentViewLayer?: number;
    heroManager: {
        getHeroesByFaction(faction: number): number[];
        getFallenHeroes(faction: number): FallenHeroData[];
        getHeroName(type: number): string;
        getAscendancyTitle(heroId: number): string;
        getInventory(heroId: number): (InventorySlot | null)[];
    };
}

export interface HeroItemSlotSnapshot {
    slotIndex: number;
    itemId: string;
    name: string;
    description: string;
    icon: string;
    colorHex: string;
    charges: number;
    cooldownRemaining: number;
}

export interface HeroRosterEntrySnapshot {
    entityId: number;
    heroType: number;
    name: string;
    shortName: string;
    role: string;
    accentColor: string;
    portrait: string;
    level: number;
    xp: number;
    maxXp: number;
    xpPct: number;
    hp: number;
    maxHp: number;
    hpPct: number;
    skillPoints: number;
    ascendancyPath: number;
    ascendancyTitle: string;
    isMythicAscended: boolean;
    isSelected: boolean;
    worldX: number;
    worldY: number;
    skills: HeroSkillRuntimeState[];
    ascendancyChoices: [HeroAscendancyOption, HeroAscendancyOption] | null;
    inventory: (HeroItemSlotSnapshot | null)[];
}

export interface FallenHeroRosterSnapshot {
    id: string;
    heroType: number;
    name: string;
    portrait: string;
    level: number;
    isReviving: boolean;
    revivePct: number;
    reviveRemaining: number;
}

export interface HeroCommandBarSnapshot {
    livingHeroes: HeroRosterEntrySnapshot[];
    fallenHeroes: FallenHeroRosterSnapshot[];
    activeHeroId: number;
    bossState: BossEncounterHudState;
}

export interface HeroCommandBarCallbacks {
    onSelectHero?: (heroId: number, focusCamera: boolean) => void;
    onCastAbility?: (heroId: number, abilityName: HeroAbilityName) => void;
    onLearnSkill?: (heroId: number, skillIdx: 1 | 2 | 3 | 4) => void;
    onToggleAutoCast?: (heroId: number, autoCastFlag: number) => void;
    onChooseAscendancy?: (heroId: number, path: 1 | 2) => void;
    onUseItem?: (heroId: number, slotIndex: number) => void;
    onDropItem?: (heroId: number, slotIndex: number) => void;
    onOpenHeroSheet?: (heroId: number) => void;
    onFocusBoss?: (boss: BossEncounterSnapshot) => void;
}

export interface HeroCommandBarHUDOptions extends HeroCommandBarCallbacks {
    container?: HTMLElement;
    bossContainer?: HTMLElement;
}

function formatSecondsCompact(seconds: number): string {
    if (seconds <= 0) return '0s';
    if (seconds < 10) return `${seconds.toFixed(1)}s`;
    const s = Math.ceil(seconds);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

/**
 * Pure snapshot collector for both the Hero Command Bar and World Boss Encounter HUD.
 */
export function collectHeroCommandBarSnapshot(
    game: HeroCommandBarGameAdapter,
    preferredHeroId: number = -1,
): HeroCommandBarSnapshot {
    const localFac = game.localPlayerIndex ?? 0;
    const heroIds = game.heroManager.getHeroesByFaction(localFac);
    const livingHeroes: HeroRosterEntrySnapshot[] = [];

    let selectedHeroId = -1;
    for (let idx = 0; idx < heroIds.length; idx++) {
        const id = heroIds[idx];
        const heroType = UnitType[id];
        const kit = getHeroSkillCatalog(heroType);
        const level = Math.max(1, HeroProgression.level[id] || 1);
        const xp = Math.max(0, HeroProgression.xp[id] || 0);
        const maxXp = Math.max(1, HeroProgression.maxXp[id] || 200);
        const hp = Math.max(0, Combat.hp[id] || 0);
        const maxHp = Math.max(1, Combat.maxHp[id] || 1);
        const isSel = Selected[id] === 1;
        if (isSel && selectedHeroId === -1) selectedHeroId = id;

        const inv = game.heroManager.getInventory(id) || [];
        const inventory: (HeroItemSlotSnapshot | null)[] = [];
        for (let slotIdx = 0; slotIdx < 6; slotIdx++) {
            const slot = inv[slotIdx] ?? null;
            if (!slot) {
                inventory.push(null);
            } else {
                const def = ITEM_DATABASE[slot.itemId];
                inventory.push({
                    slotIndex: slotIdx,
                    itemId: slot.itemId,
                    name: def ? def.name : slot.itemId,
                    description: def ? def.description : '',
                    icon: def ? def.icon : 'sparkles',
                    colorHex: def ? `#${def.color.toString(16).padStart(6, '0')}` : '#fbbf24',
                    charges: slot.charges,
                    cooldownRemaining: Math.max(0, slot.cooldownTimer || 0),
                });
            }
        }

        const ascendancyPath = HeroProgression.ascendancyPath[id] || 0;
        const ascendancyTitle = game.heroManager.getAscendancyTitle(id) || '';

        livingHeroes.push({
            entityId: id,
            heroType,
            name: kit?.name ?? game.heroManager.getHeroName(heroType),
            shortName: kit?.shortName ?? game.heroManager.getHeroName(heroType),
            role: kit?.role ?? 'Champion',
            accentColor: kit?.accentColor ?? '#fbbf24',
            portrait: UNIT_PORTRAITS[heroType] || '/assets/fighter.webp',
            level,
            xp,
            maxXp,
            xpPct: Math.max(0, Math.min(100, (xp / maxXp) * 100)),
            hp,
            maxHp,
            hpPct: Math.max(0, Math.min(100, (hp / maxHp) * 100)),
            skillPoints: HeroProgression.skillPoints[id] || 0,
            ascendancyPath,
            ascendancyTitle,
            isMythicAscended: HeroProgression.isMythicAscended[id] === 1,
            isSelected: isSel,
            worldX: Transform.x[id] || 0,
            worldY: Transform.y[id] || 0,
            skills: getHeroSkillStates(id),
            ascendancyChoices: level >= 6 && ascendancyPath === 0 && kit ? kit.ascendancies : null,
            inventory,
        });
    }

    const fallenRaw = game.heroManager.getFallenHeroes(localFac) || [];
    const fallenHeroes: FallenHeroRosterSnapshot[] = fallenRaw.map((f) => {
        const pct = Math.max(0, Math.min(100, (f.reviveProgress || 0) * 100));
        const rem = f.isReviving ? Math.max(0, (1 - (f.reviveProgress || 0)) * (f.reviveDuration || 30)) : 0;
        return {
            id: f.id,
            heroType: f.heroType,
            name: f.heroName,
            portrait: UNIT_PORTRAITS[f.heroType] || '/assets/fighter.webp',
            level: f.level,
            isReviving: f.isReviving,
            revivePct: pct,
            reviveRemaining: rem,
        };
    });

    // Active hero resolution: selected hero -> pinned hero -> first living hero
    let activeHeroId = selectedHeroId;
    if (activeHeroId === -1 && preferredHeroId !== -1 && livingHeroes.some((hEntry) => hEntry.entityId === preferredHeroId)) {
        activeHeroId = preferredHeroId;
    }
    if (activeHeroId === -1 && livingHeroes.length > 0) {
        activeHeroId = livingHeroes[0].entityId;
    }

    const bossState = collectActiveBossEncounters(localFac, game.currentViewLayer || 0);

    return {
        livingHeroes,
        fallenHeroes,
        activeHeroId,
        bossState,
    };
}

/**
 * Interactive Hero Command Bar & World Boss Encounter / Telegraph HUD.
 * Built with pure DOM helpers (zero innerHTML) and signature-diffed rendering.
 */
export class HeroCommandBarHUD {
    private heroRoot: HTMLElement;
    private bossRoot: HTMLElement;
    private callbacks: HeroCommandBarCallbacks;
    private visible: boolean = false;
    private collapsed: boolean = false;
    private pinnedHeroId: number = -1;
    private pinnedBossId: number = -1;
    private lastHeroSignature: string = '';
    private lastBossSignature: string = '';
    private lastSnapshot: HeroCommandBarSnapshot | null = null;

    constructor(options: HeroCommandBarHUDOptions = {}) {
        this.callbacks = options;

        this.heroRoot = h('aside', {
            id: 'hero-command-bar',
            className: 'hcb-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Hero Command Bar' },
        });

        this.bossRoot = h('section', {
            id: 'world-boss-hud',
            className: 'wbh-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'World Boss Encounter Status' },
        });

        const heroMount = options.container ?? (typeof document !== 'undefined' ? document.body : null);
        if (heroMount) heroMount.appendChild(this.heroRoot);

        const bossMount = options.bossContainer ?? options.container ?? (typeof document !== 'undefined' ? document.body : null);
        if (bossMount) bossMount.appendChild(this.bossRoot);
    }

    public getElement(): HTMLElement {
        return this.heroRoot;
    }

    public getBossElement(): HTMLElement {
        return this.bossRoot;
    }

    public getLastSnapshot(): HeroCommandBarSnapshot | null {
        return this.lastSnapshot;
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (!visible) {
            this.heroRoot.classList.add('hidden');
            this.bossRoot.classList.add('hidden');
        }
    }

    public isVisible(): boolean {
        return this.visible;
    }

    public isCollapsed(): boolean {
        return this.collapsed;
    }

    public setCollapsed(collapsed: boolean): void {
        if (this.collapsed === collapsed) return;
        this.collapsed = collapsed;
        this.lastHeroSignature = '';
        if (this.lastSnapshot && this.visible) {
            this.renderHeroBar(this.lastSnapshot);
        }
    }

    public update(game: HeroCommandBarGameAdapter): void {
        if (!this.visible) return;

        const snap = collectHeroCommandBarSnapshot(game, this.pinnedHeroId);
        this.lastSnapshot = snap;
        if (snap.activeHeroId !== -1) {
            this.pinnedHeroId = snap.activeHeroId;
        }

        this.renderHeroBar(snap);
        this.renderBossHud(snap.bossState);
    }

    private computeHeroSignature(snap: HeroCommandBarSnapshot): string {
        const active = snap.livingHeroes.find((e) => e.entityId === snap.activeHeroId);
        const rosterSig = snap.livingHeroes
            .map((e) => `${e.entityId}:${e.level}:${Math.round(e.hp)}:${e.skillPoints}:${e.isSelected ? 1 : 0}`)
            .join(',');
        const fallenSig = snap.fallenHeroes
            .map((f) => `${f.id}:${f.isReviving ? 1 : 0}:${Math.round(f.revivePct)}`)
            .join(',');
        const skillSig = active
            ? active.skills
                .map((s) => `${s.rank}:${s.canUpgrade ? 1 : 0}:${Math.ceil(s.cooldownRemaining * 5)}:${s.autoCastActive ? 1 : 0}`)
                .join('|')
            : '';
        const invSig = active
            ? active.inventory
                .map((slot) => (slot ? `${slot.itemId}:${slot.charges}:${Math.ceil(slot.cooldownRemaining)}` : '-'))
                .join('|')
            : '';
        return `${this.collapsed ? 1 : 0}#${snap.activeHeroId}#${rosterSig}#${fallenSig}#${active?.xp ?? 0}#${active?.ascendancyPath ?? 0}#${active?.isMythicAscended ? 1 : 0}#${skillSig}#${invSig}`;
    }

    private computeBossSignature(bossState: BossEncounterHudState): string {
        const encSig = bossState.encounters
            .map((b) => {
                const t = b.activeTelegraph;
                const tSig = t ? `${t.abilityName}:${Math.ceil(t.remaining * 10)}` : 'none';
                return `${b.entityId}:${Math.round(b.hp)}:${b.phase}:${b.isEnraged ? 1 : 0}:${Math.ceil(b.transitionRemaining)}:${tSig}`;
            })
            .join('|');
        return `${this.pinnedBossId}#${Math.ceil(bossState.slayerBuffRemaining)}#${encSig}`;
    }

    private renderHeroBar(snap: HeroCommandBarSnapshot): void {
        const hasAnyHeroes = snap.livingHeroes.length > 0 || snap.fallenHeroes.length > 0;
        if (!hasAnyHeroes) {
            this.heroRoot.classList.add('hidden');
            this.lastHeroSignature = '';
            return;
        }
        this.heroRoot.classList.remove('hidden');

        const sig = this.computeHeroSignature(snap);
        if (sig === this.lastHeroSignature) return;
        this.lastHeroSignature = sig;

        const activeHero = snap.livingHeroes.find((e) => e.entityId === snap.activeHeroId) ?? null;

        // 1. Hero Roster Strip (Living + Fallen)
        const rosterNodes: HTMLElement[] = [];
        for (const hero of snap.livingHeroes) {
            const isActive = hero.entityId === snap.activeHeroId;
            const rosterBtn = h('button', {
                type: 'button',
                className: `hcb-roster-card${isActive ? ' is-active' : ''}${hero.skillPoints > 0 ? ' has-sp' : ''}`,
                title: `${hero.name} (Lv ${hero.level}) — Click to select, double-click to focus`,
                attrs: { 'data-hero-id': String(hero.entityId) },
                onClick: () => {
                    this.pinnedHeroId = hero.entityId;
                    this.callbacks.onSelectHero?.(hero.entityId, false);
                },
            },
                h('div', { className: 'hcb-roster-portrait-wrap' },
                    h('img', { className: 'hcb-roster-portrait', src: hero.portrait, alt: hero.shortName }),
                    h('span', { className: 'hcb-roster-lvl' }, String(hero.level)),
                    hero.skillPoints > 0
                        ? h('span', { className: 'hcb-roster-sp', title: `${hero.skillPoints} unspent skill point(s)` }, `+${hero.skillPoints}`)
                        : null,
                ),
                h('div', { className: 'hcb-roster-hp-track' },
                    h('div', {
                        className: 'hcb-roster-hp-fill',
                        style: `width:${hero.hpPct.toFixed(1)}%;`,
                    }),
                ),
            );
            rosterBtn.addEventListener('dblclick', () => {
                this.pinnedHeroId = hero.entityId;
                this.callbacks.onSelectHero?.(hero.entityId, true);
            });
            rosterNodes.push(rosterBtn);
        }

        for (const fallen of snap.fallenHeroes) {
            const fallenEl = h('div', {
                className: 'hcb-roster-card is-fallen',
                title: fallen.isReviving
                    ? `${fallen.name} reviving at Altar (${formatSecondsCompact(fallen.reviveRemaining)})`
                    : `${fallen.name} fallen — Revive at your Hero Altar`,
            },
                h('div', { className: 'hcb-roster-portrait-wrap' },
                    h('img', { className: 'hcb-roster-portrait', src: fallen.portrait, alt: fallen.name }),
                    h('span', { className: 'hcb-roster-lvl is-fallen' },
                        fallen.isReviving ? formatSecondsCompact(fallen.reviveRemaining) : 'Altar',
                    ),
                ),
                h('div', { className: 'hcb-roster-hp-track' },
                    h('div', {
                        className: 'hcb-roster-revive-fill',
                        style: `width:${fallen.revivePct.toFixed(1)}%;`,
                    }),
                ),
            );
            rosterNodes.push(fallenEl);
        }

        const collapseBtn = h('button', {
            type: 'button',
            className: 'hcb-collapse-btn',
            title: this.collapsed ? 'Expand Hero Command Bar' : 'Compact Hero Command Bar',
            attrs: { 'aria-expanded': this.collapsed ? 'false' : 'true' },
            onClick: () => this.setCollapsed(!this.collapsed),
        }, this.collapsed ? 'Expand' : 'Compact');

        if (this.collapsed || !activeHero) {
            const compactStatus = activeHero
                ? h('div', { className: 'hcb-compact-meta' },
                    h('span', { className: 'hcb-hero-name' }, activeHero.shortName),
                    h('span', { className: 'hcb-compact-hp' }, `${Math.round(activeHero.hp)}/${Math.round(activeHero.maxHp)} HP`),
                    activeHero.skillPoints > 0
                        ? h('span', { className: 'hcb-sp-callout' }, `+${activeHero.skillPoints} SP`)
                        : null,
                )
                : h('div', { className: 'hcb-compact-meta' },
                    h('span', { className: 'hcb-hero-name' }, 'Fallen Hero'),
                    h('span', { className: 'hcb-compact-hp' }, 'Revive at Hero Altar'),
                );

            this.heroRoot.classList.add('is-compact');
            this.heroRoot.replaceChildren(
                h('div', { className: 'hcb-top-rail' },
                    h('div', { className: 'hcb-roster-strip' }, ...rosterNodes),
                    compactStatus,
                    activeHero
                        ? h('button', {
                            type: 'button',
                            className: `hcb-sheet-btn${activeHero.skillPoints > 0 ? ' has-sp' : ''}`,
                            onClick: () => this.callbacks.onOpenHeroSheet?.(activeHero.entityId),
                        }, 'Talents [C]')
                        : null,
                    collapseBtn,
                ),
            );
            refreshIcons(this.heroRoot);
            return;
        }

        this.heroRoot.classList.remove('is-compact');

        // 2. Active Hero Identity Header
        const identityRow = h('div', { className: 'hcb-identity' },
            h('div', { className: 'hcb-identity-text' },
                h('div', { className: 'hcb-name-line' },
                    h('span', { className: 'hcb-hero-name', style: `color:${activeHero.accentColor};` }, activeHero.shortName),
                    h('span', { className: 'hcb-hero-meta-sep' }, '·'),
                    h('span', { className: 'hcb-hero-title' },
                        activeHero.ascendancyTitle || activeHero.role,
                    ),
                    activeHero.isMythicAscended
                        ? h('span', { className: 'hcb-mythic-mark' }, 'Mythic')
                        : null,
                ),
                h('div', { className: 'hcb-vitals-row' },
                    h('div', { className: 'hcb-vital-meter' },
                        h('div', { className: 'hcb-vital-track' },
                            h('div', { className: 'hcb-vital-fill is-hp', style: `width:${activeHero.hpPct.toFixed(1)}%;` }),
                        ),
                        h('span', { className: 'hcb-vital-label' }, `${Math.round(activeHero.hp)} / ${Math.round(activeHero.maxHp)}`),
                    ),
                    h('div', { className: 'hcb-vital-meter is-xp' },
                        h('div', { className: 'hcb-vital-track' },
                            h('div', { className: 'hcb-vital-fill is-xp', style: `width:${activeHero.xpPct.toFixed(1)}%;` }),
                        ),
                        h('span', { className: 'hcb-vital-label' }, `Lv ${activeHero.level} · ${Math.round(activeHero.xpPct)}%`),
                    ),
                ),
            ),
            h('div', { className: 'hcb-header-actions' },
                h('button', {
                    type: 'button',
                    className: `hcb-sheet-btn${activeHero.skillPoints > 0 ? ' has-sp' : ''}`,
                    title: 'Open Hero RPG Skill Trees, Relic Gem Forge & Mythic Ascension [C]',
                    onClick: () => this.callbacks.onOpenHeroSheet?.(activeHero.entityId),
                },
                    lucideIcon('git-branch', 'width:13px;height:13px;'),
                    activeHero.skillPoints > 0
                        ? `Talents (+${activeHero.skillPoints} SP)`
                        : 'Talents [C]',
                ),
                collapseBtn,
            ),
        );

        // 3. 4-Skill Command Deck with live cooldown sweeps & inline + upgrade buttons
        const skillCards = activeHero.skills.map((skill) => {
            const { def } = skill;
            const isLockedUlt = def.skillIdx === 4 && !skill.isLearned;
            const isOnCooldown = skill.cooldownRemaining > 0.05;
            const tooltipLines = [
                `${def.label} (Rank ${skill.rank}/${skill.maxRank})`,
                def.description,
                def.rankScalingText,
                def.autoCastFlag ? 'Right-Click: Toggle Auto-Cast' : '',
            ].filter(Boolean).join('\n');

            const rankPips: HTMLElement[] = [];
            for (let r = 1; r <= skill.maxRank; r++) {
                rankPips.push(h('span', {
                    className: `hcb-rank-pip${r <= skill.rank ? ' is-filled' : ''}${def.skillIdx === 4 ? ' is-ult' : ''}`,
                }));
            }

            const upgradeBtn = skill.canUpgrade
                ? h('button', {
                    type: 'button',
                    className: 'hcb-skill-upgrade-btn',
                    title: `Upgrade ${def.label} to Rank ${skill.rank + 1} (1 SP)`,
                    attrs: { 'data-upgrade-skill': String(def.skillIdx) },
                    onClick: (ev: MouseEvent) => {
                        ev.stopPropagation();
                        this.callbacks.onLearnSkill?.(activeHero.entityId, def.skillIdx);
                    },
                }, '+')
                : null;

            const castDisabled = def.isPassive || isLockedUlt || isOnCooldown || !def.abilityName;

            const skillBtn = h('button', {
                type: 'button',
                className: [
                    'hcb-skill-btn',
                    def.isPassive ? 'is-passive' : '',
                    isLockedUlt ? 'is-locked' : '',
                    isOnCooldown ? 'is-cooldown' : '',
                    skill.autoCastActive ? 'is-autocast' : '',
                ].filter(Boolean).join(' '),
                disabled: castDisabled && !def.autoCastFlag,
                title: tooltipLines,
                attrs: {
                    'data-skill-idx': String(def.skillIdx),
                    'data-ability': def.abilityName ?? '',
                },
                onClick: () => {
                    if (!castDisabled && def.abilityName) {
                        this.callbacks.onCastAbility?.(activeHero.entityId, def.abilityName);
                    }
                },
            },
                isOnCooldown
                    ? h('div', {
                        className: 'hcb-cd-sweep',
                        style: `height:${(skill.cooldownPct * 100).toFixed(1)}%;`,
                    })
                    : null,
                h('div', { className: 'hcb-skill-top' },
                    h('span', { className: 'hcb-hotkey' }, def.hotkey || 'P'),
                    skill.autoCastActive
                        ? h('span', { className: 'hcb-autocast-dot', title: 'Auto-Cast Enabled' })
                        : null,
                ),
                h('div', { className: 'hcb-skill-icon' },
                    lucideIcon(def.icon, 'width:18px;height:18px;'),
                ),
                isOnCooldown
                    ? h('span', { className: 'hcb-cd-text' }, formatSecondsCompact(skill.cooldownRemaining))
                    : (isLockedUlt
                        ? h('span', { className: 'hcb-lock-text' }, 'Lv 6')
                        : (def.isPassive
                            ? h('span', { className: 'hcb-passive-text' }, 'Passive')
                            : null)),
                h('span', { className: 'hcb-skill-label' }, def.shortLabel),
                h('div', { className: 'hcb-rank-pips' }, ...rankPips),
            );
            skillBtn.addEventListener('contextmenu', (ev: MouseEvent) => {
                if (def.autoCastFlag) {
                    ev.preventDefault();
                    this.callbacks.onToggleAutoCast?.(activeHero.entityId, def.autoCastFlag);
                }
            });

            return h('div', {
                className: `hcb-skill-slot${def.skillIdx === 4 ? ' is-ult' : ''}${skill.canUpgrade ? ' can-upgrade' : ''}`,
            },
                upgradeBtn,
                skillBtn,
            );
        });

        // 4. Compact 6-slot Item Belt
        const itemBelt = h('div', { className: 'hcb-item-belt', attrs: { 'aria-label': 'Hero Inventory' } },
            ...activeHero.inventory.map((slot, slotIdx) => {
                if (!slot) {
                    return h('div', { className: 'hcb-item-slot is-empty', title: `Item Slot ${slotIdx + 1} (Empty)` });
                }
                const itemBtn = h('button', {
                    type: 'button',
                    className: `hcb-item-slot${slot.cooldownRemaining > 0 ? ' is-cooldown' : ''}`,
                    title: `${slot.name}\n${slot.description}\nLeft-Click: Use | Right-Click: Drop`,
                    attrs: { 'data-item-slot': String(slotIdx) },
                    onClick: () => this.callbacks.onUseItem?.(activeHero.entityId, slotIdx),
                },
                    lucideIcon(slot.icon, `width:15px;height:15px;color:${slot.colorHex};`),
                    slot.charges > 1 ? h('span', { className: 'hcb-item-charges' }, `x${slot.charges}`) : null,
                    slot.cooldownRemaining > 0
                        ? h('span', { className: 'hcb-item-cd' }, `${Math.ceil(slot.cooldownRemaining)}s`)
                        : null,
                );
                itemBtn.addEventListener('contextmenu', (ev: MouseEvent) => {
                    ev.preventDefault();
                    this.callbacks.onDropItem?.(activeHero.entityId, slotIdx);
                });
                return itemBtn;
            }),
        );

        // 5. Level 6 Ascendancy Quick-Pick Banner (only when ready)
        const ascendancyStrip = activeHero.ascendancyChoices
            ? h('div', { className: 'hcb-ascendancy-strip', attrs: { 'data-testid': 'hero-ascendancy-strip' } },
                h('span', { className: 'hcb-asc-prompt' }, 'Lv 6 Ascendancy Ready'),
                ...activeHero.ascendancyChoices.map((opt) =>
                    h('button', {
                        type: 'button',
                        className: 'hcb-asc-btn',
                        attrs: { 'data-ascendancy-path': String(opt.path) },
                        title: opt.summary,
                        onClick: () => this.callbacks.onChooseAscendancy?.(activeHero.entityId, opt.path),
                    },
                        lucideIcon(opt.icon, 'width:13px;height:13px;'),
                        h('span', { className: 'hcb-asc-title' }, opt.title),
                        h('span', { className: 'hcb-asc-summary' }, opt.summary),
                    ),
                ),
            )
            : null;

        const rootChildren: HTMLElement[] = [
            h('div', { className: 'hcb-top-rail' },
                h('div', { className: 'hcb-roster-strip' }, ...rosterNodes),
                identityRow,
            ),
        ];
        if (ascendancyStrip) rootChildren.push(ascendancyStrip);
        rootChildren.push(
            h('div', { className: 'hcb-command-row' },
                h('div', { className: 'hcb-skills-grid' }, ...skillCards),
                itemBelt,
            ),
        );
        this.heroRoot.replaceChildren(...rootChildren);

        refreshIcons(this.heroRoot);
    }

    private renderBossHud(bossState: BossEncounterHudState): void {
        const hasBosses = bossState.encounters.length > 0;
        const hasSlayer = bossState.slayerBuffRemaining > 0;

        if (!hasBosses && !hasSlayer) {
            this.bossRoot.classList.add('hidden');
            this.lastBossSignature = '';
            return;
        }
        this.bossRoot.classList.remove('hidden');

        const sig = this.computeBossSignature(bossState);
        if (sig === this.lastBossSignature) return;
        this.lastBossSignature = sig;

        const children: HTMLElement[] = [];

        if (hasBosses) {
            // If any boss is actively telegraphing, always surface it first; otherwise honor pinned boss tab
            const telegraphingBoss = bossState.encounters.find((b) => b.activeTelegraph !== null);
            const primaryBoss = telegraphingBoss
                ?? bossState.encounters.find((b) => b.entityId === this.pinnedBossId)
                ?? bossState.encounters[0];

            const bossTabs = bossState.encounters.length > 1
                ? h('div', { className: 'wbh-tabs' },
                    ...bossState.encounters.map((b) =>
                        h('button', {
                            type: 'button',
                            className: `wbh-tab${b.entityId === primaryBoss.entityId ? ' is-active' : ''}${b.activeTelegraph ? ' is-alert' : ''}`,
                            onClick: () => {
                                this.pinnedBossId = b.entityId;
                                this.callbacks.onFocusBoss?.(b);
                                this.lastBossSignature = '';
                                this.renderBossHud(bossState);
                            },
                        }, b.name),
                    ),
                )
                : null;

            const phaseClass = primaryBoss.isUntargetable
                ? 'is-shield'
                : (primaryBoss.isEnraged || primaryBoss.phase === 3 ? 'is-enraged' : (primaryBoss.phase === 2 ? 'is-phase2' : ''));

            const bossCard = h('div', {
                className: `wbh-card ${phaseClass}${primaryBoss.activeTelegraph ? ' has-telegraph' : ''}`,
                style: `--boss-accent:${primaryBoss.themeColor};`,
            },
                bossTabs,
                h('button', {
                    type: 'button',
                    className: 'wbh-focus-btn',
                    title: `Click to center camera on ${primaryBoss.name}`,
                    onClick: () => this.callbacks.onFocusBoss?.(primaryBoss),
                },
                    h('div', { className: 'wbh-header-row' },
                        h('div', { className: 'wbh-title-group' },
                            lucideIcon('skull', `width:15px;height:15px;color:${primaryBoss.themeColor};`),
                            h('span', { className: 'wbh-boss-name' }, primaryBoss.name),
                            h('span', { className: 'wbh-boss-epithet' }, primaryBoss.epithet),
                        ),
                        h('div', { className: 'wbh-phase-group' },
                            h('span', { className: `wbh-phase-label ${phaseClass}` }, primaryBoss.phaseLabel),
                            h('span', { className: 'wbh-hp-readout' },
                                `${Math.round(primaryBoss.hp).toLocaleString()} / ${Math.round(primaryBoss.maxHp).toLocaleString()} (${Math.ceil(primaryBoss.hpPct)}%)`,
                            ),
                        ),
                    ),
                    h('div', { className: 'wbh-hp-track' },
                        h('div', {
                            className: `wbh-hp-fill ${phaseClass}`,
                            style: `width:${primaryBoss.hpPct.toFixed(1)}%;`,
                        }),
                        h('span', { className: 'wbh-phase-tick', style: 'left:33%;' }),
                        h('span', { className: 'wbh-phase-tick', style: 'left:66%;' }),
                    ),
                ),
                primaryBoss.activeTelegraph
                    ? h('div', {
                        className: `wbh-telegraph-alert${primaryBoss.activeTelegraph.progress >= 0.7 ? ' is-urgent' : ''}`,
                        style: `--telegraph-color:${primaryBoss.activeTelegraph.cssColor};`,
                        role: 'alert',
                    },
                        h('div', { className: 'wbh-telegraph-head' },
                            lucideIcon('alert-triangle', `width:14px;height:14px;color:${primaryBoss.activeTelegraph.cssColor};`),
                            h('span', { className: 'wbh-telegraph-name' }, `INCOMING: ${primaryBoss.activeTelegraph.abilityName}`),
                            h('span', { className: 'wbh-telegraph-hint' }, primaryBoss.activeTelegraph.dodgeHint),
                            h('span', { className: 'wbh-telegraph-timer' }, formatSecondsCompact(primaryBoss.activeTelegraph.remaining)),
                        ),
                        h('div', { className: 'wbh-telegraph-track' },
                            h('div', {
                                className: 'wbh-telegraph-fill',
                                style: `width:${(primaryBoss.activeTelegraph.progress * 100).toFixed(1)}%;`,
                            }),
                        ),
                    )
                    : null,
            );

            children.push(bossCard);
        }

        if (hasSlayer) {
            children.push(
                h('div', { className: 'wbh-slayer-bar' },
                    lucideIcon('crown', 'width:14px;height:14px;color:#fbbf24;'),
                    h('span', { className: 'wbh-slayer-label' }, 'World Boss Slayer Active'),
                    h('span', { className: 'wbh-slayer-bonus' }, '+25% Army Dmg · +20% Move Speed'),
                    h('span', { className: 'wbh-slayer-timer' }, formatSecondsCompact(bossState.slayerBuffRemaining)),
                ),
            );
        }

        this.bossRoot.replaceChildren(...children);
        refreshIcons(this.bossRoot);
    }

    public destroy(): void {
        this.heroRoot.remove();
        this.bossRoot.remove();
    }
}
