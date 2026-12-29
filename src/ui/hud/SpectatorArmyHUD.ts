import {
    ActiveEntities,
    Combat,
    ComponentMask,
    Faction,
    HeroProgression,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import {
    isBuildingType,
    isHeroTargetType,
    isPopulationUnit,
    isTownHall,
} from '../../ecs/structureTypes';
import { h } from '../dom';

export type SpectatorVisionMode = 'god' | 'p1' | 'p2';

export interface WorldPoint {
    x: number;
    y: number;
}

export interface SpectatorHeroStatus {
    entityId: number;
    level: number;
    hpPct: number;
    x: number;
    y: number;
}

export interface SpectatorFactionStats {
    factionIndex: 0 | 1;
    factionName: string;
    gold: number;
    wood: number;
    stone: number;
    food: number;
    pop: number;
    maxPop: number;
    workers: number;
    combatUnits: number;
    buildings: number;
    armyValue: number;
    kills: number;
    losses: number;
    wave: number;
    hero: SpectatorHeroStatus | null;
    basePos: WorldPoint | null;
    armyCentroid: WorldPoint | null;
}

export interface SpectatorComparisonSnapshot {
    gameTime: number;
    visionMode: SpectatorVisionMode;
    blue: SpectatorFactionStats;
    red: SpectatorFactionStats;
    powerShareBluePct: number;
    battlePos: WorldPoint | null;
}

export interface SpectatorGameAdapter {
    gameTime: number;
    playerFaction: string;
    aiFaction: string;
    resources: number;
    wood: number;
    stone: number;
    food: number;
    aiResources: number;
    aiWood: number;
    aiStone: number;
    aiFood: number;
    killsBlue: number;
    lossesBlue: number;
    killsRed: number;
    lossesRed: number;
    fowEnabled: boolean;
    fowVisionFaction: number;
    mapNeedsRedraw: boolean;
    camera: { x: number; y: number; scale: number };
    renderManager?: { fowUpdateTimer: number; minimapUpdateTimer: number };
    playerAIDirector?: { currentWave: number };
    aiDirector?: { currentWave: number };
    getPopulation(faction: number): number;
    getMaxPopulation(faction: number): number;
}

export interface SpectatorArmyHUDOptions {
    /** Mount container (defaults to document.body). */
    container?: HTMLElement;
    /** Offset mode: 'spectator' sits below #spectator-top-bar; 'replay' sits at top of viewport. */
    placement?: 'spectator' | 'replay';
    onVisionChange?: (mode: SpectatorVisionMode) => void;
    onJumpCamera?: (target: WorldPoint, label: string) => void;
}

export function getSpectatorVisionMode(game: Pick<SpectatorGameAdapter, 'fowEnabled' | 'fowVisionFaction'>): SpectatorVisionMode {
    if (!game.fowEnabled) return 'god';
    return game.fowVisionFaction === 1 ? 'p2' : 'p1';
}

export function applySpectatorVisionMode(
    game: Pick<SpectatorGameAdapter, 'fowEnabled' | 'fowVisionFaction' | 'mapNeedsRedraw' | 'renderManager'>,
    mode: SpectatorVisionMode,
): void {
    if (mode === 'god') {
        game.fowEnabled = false;
        game.fowVisionFaction = 0;
    } else if (mode === 'p1') {
        game.fowEnabled = true;
        game.fowVisionFaction = 0;
    } else {
        game.fowEnabled = true;
        game.fowVisionFaction = 1;
    }
    if (game.renderManager) {
        game.renderManager.fowUpdateTimer = 1;
        game.renderManager.minimapUpdateTimer = 1;
    }
    game.mapNeedsRedraw = true;
}

export function panCameraToWorld(
    game: Pick<SpectatorGameAdapter, 'camera' | 'mapNeedsRedraw'>,
    x: number,
    y: number,
    viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280,
    viewportHeight: number = typeof window !== 'undefined' ? window.innerHeight : 720,
): void {
    const scale = game.camera.scale || 1;
    game.camera.x = -x * scale + viewportWidth / 2;
    game.camera.y = -y * scale + viewportHeight / 2;
    game.mapNeedsRedraw = true;
}

/**
 * Computes a complete live side-by-side comparison snapshot of Blue (faction 0)
 * vs Red (faction 1) directly from active ECS arrays and Game resource state.
 */
export function collectSpectatorComparisonSnapshot(game: SpectatorGameAdapter): SpectatorComparisonSnapshot {
    const makeSide = (factionIndex: 0 | 1): SpectatorFactionStats => ({
        factionIndex,
        factionName: factionIndex === 0 ? game.playerFaction : game.aiFaction,
        gold: Math.max(0, Math.floor(factionIndex === 0 ? game.resources : game.aiResources)),
        wood: Math.max(0, Math.floor(factionIndex === 0 ? game.wood : game.aiWood)),
        stone: Math.max(0, Math.floor(factionIndex === 0 ? game.stone : game.aiStone)),
        food: Math.max(0, Math.floor(factionIndex === 0 ? game.food : game.aiFood)),
        pop: game.getPopulation(factionIndex),
        maxPop: game.getMaxPopulation(factionIndex),
        workers: 0,
        combatUnits: 0,
        buildings: 0,
        armyValue: 0,
        kills: factionIndex === 0 ? game.killsBlue : game.killsRed,
        losses: factionIndex === 0 ? game.lossesBlue : game.lossesRed,
        wave: factionIndex === 0
            ? (game.playerAIDirector?.currentWave ?? 1)
            : (game.aiDirector?.currentWave ?? 1),
        hero: null,
        basePos: null,
        armyCentroid: null,
    });

    const sides: [SpectatorFactionStats, SpectatorFactionStats] = [makeSide(0), makeSide(1)];
    const centroidAcc = [
        { sx: 0, sy: 0, n: 0 },
        { sx: 0, sy: 0, n: 0 },
    ];
    const combatCoords: [WorldPoint[], WorldPoint[]] = [[], []];
    const fallbackBuildingPos: [WorldPoint | null, WorldPoint | null] = [null, null];

    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;
    for (let k = 0; k < count; k++) {
        const id = dense[k];
        const mask = Masks[id];
        if ((mask & (ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Transform)) !== (ComponentMask.Faction | ComponentMask.UnitType | ComponentMask.Transform)) {
            continue;
        }
        const fac = Faction[id];
        if (fac !== 0 && fac !== 1) continue;

        const hp = Combat.hp[id];
        if (hp <= 0) continue;

        const uType = UnitType[id];
        const x = Transform.x[id];
        const y = Transform.y[id];
        const side = sides[fac];

        if (isBuildingType(uType)) {
            side.buildings++;
            if (isTownHall(uType) && !side.basePos) {
                side.basePos = { x, y };
            } else if (!fallbackBuildingPos[fac]) {
                fallbackBuildingPos[fac] = { x, y };
            }
            continue;
        }

        if (!isPopulationUnit(uType)) continue;

        if (uType === 1) {
            side.workers++;
            side.armyValue += 15;
            continue;
        }

        side.combatUnits++;
        const maxHp = Math.max(1, Combat.maxHp[id] || hp);
        const dmg = Math.max(1, Combat.damage[id] || 8);
        const unitScore = Math.round(maxHp * 0.25 + dmg * 4);
        side.armyValue += Math.max(25, unitScore);

        centroidAcc[fac].sx += x;
        centroidAcc[fac].sy += y;
        centroidAcc[fac].n++;
        if (combatCoords[fac].length < 48) {
            combatCoords[fac].push({ x, y });
        }

        if (isHeroTargetType(uType) && !side.hero) {
            side.hero = {
                entityId: id,
                level: Math.max(1, HeroProgression.level[id] || 1),
                hpPct: Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))),
                x,
                y,
            };
        }
    }

    for (let f = 0; f < 2; f++) {
        if (!sides[f].basePos && fallbackBuildingPos[f]) {
            sides[f].basePos = fallbackBuildingPos[f];
        }
        if (centroidAcc[f].n > 0) {
            sides[f].armyCentroid = {
                x: centroidAcc[f].sx / centroidAcc[f].n,
                y: centroidAcc[f].sy / centroidAcc[f].n,
            };
        }
    }

    // Locate the active battle point (closest opposing combat pair, or midpoint of armies)
    let battlePos: WorldPoint | null = null;
    if (combatCoords[0].length > 0 && combatCoords[1].length > 0) {
        let bestDistSq = Infinity;
        let bestA = combatCoords[0][0];
        let bestB = combatCoords[1][0];
        for (let i = 0; i < combatCoords[0].length; i++) {
            const a = combatCoords[0][i];
            for (let j = 0; j < combatCoords[1].length; j++) {
                const b = combatCoords[1][j];
                const dx = a.x - b.x;
                const dy = a.y - b.y;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestDistSq) {
                    bestDistSq = d2;
                    bestA = a;
                    bestB = b;
                }
            }
        }
        battlePos = { x: (bestA.x + bestB.x) * 0.5, y: (bestA.y + bestB.y) * 0.5 };
    } else if (sides[0].armyCentroid && sides[1].armyCentroid) {
        battlePos = {
            x: (sides[0].armyCentroid.x + sides[1].armyCentroid.x) * 0.5,
            y: (sides[0].armyCentroid.y + sides[1].armyCentroid.y) * 0.5,
        };
    } else {
        battlePos = sides[0].armyCentroid || sides[1].armyCentroid || sides[0].basePos || sides[1].basePos;
    }

    const totalPower = sides[0].armyValue + sides[1].armyValue;
    const powerShareBluePct = totalPower > 0
        ? Math.round((sides[0].armyValue / totalPower) * 100)
        : 50;

    return {
        gameTime: game.gameTime,
        visionMode: getSpectatorVisionMode(game),
        blue: sides[0],
        red: sides[1],
        powerShareBluePct,
        battlePos,
    };
}

function formatCompact(n: number): string {
    if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
    return `${Math.round(n)}`;
}

/**
 * Unified Spectator Vision Switcher & Live Army Comparison HUD.
 * Works identically in both AI-vs-AI Spectator Mode and Replay Theater playback.
 */
export class SpectatorArmyHUD {
    public readonly rootEl: HTMLElement;
    private isCollapsed: boolean = false;
    private isVisible: boolean = false;
    private lastSnapshot: SpectatorComparisonSnapshot | null = null;
    private readonly options: SpectatorArmyHUDOptions;

    private visionBtns: Record<SpectatorVisionMode, HTMLButtonElement>;
    private collapseBtn: HTMLButtonElement;
    private bodyEl: HTMLElement;
    private jumpBtns: {
        blueBase: HTMLButtonElement;
        battle: HTMLButtonElement;
        redBase: HTMLButtonElement;
        blueHero: HTMLButtonElement;
        redHero: HTMLButtonElement;
    };
    private blueHeaderEl: HTMLElement;
    private redHeaderEl: HTMLElement;
    private powerBlueFill: HTMLElement;
    private powerRedFill: HTMLElement;
    private powerBlueLabel: HTMLElement;
    private powerRedLabel: HTMLElement;
    private metricsGridEl: HTMLElement;

    constructor(options: SpectatorArmyHUDOptions = {}) {
        this.options = options;

        const makeVisionBtn = (mode: SpectatorVisionMode, label: string, title: string): HTMLButtonElement => {
            const btn = h('button', {
                type: 'button',
                className: 'spec-hud-seg-btn',
                title,
                attrs: { 'data-vision': mode },
                onClick: () => {
                    this.setActiveVisionButton(mode);
                    this.options.onVisionChange?.(mode);
                },
            }, label) as HTMLButtonElement;
            return btn;
        };

        this.visionBtns = {
            god: makeVisionBtn('god', 'All Vision', 'Disable Fog of War and reveal entire map'),
            p1: makeVisionBtn('p1', 'Blue FOW', 'View Fog of War from Blue perspective'),
            p2: makeVisionBtn('p2', 'Red FOW', 'View Fog of War from Red perspective'),
        };

        const makeJumpBtn = (label: string, getPoint: () => WorldPoint | null): HTMLButtonElement => {
            return h('button', {
                type: 'button',
                className: 'spec-hud-jump-btn',
                onClick: () => {
                    const pt = getPoint();
                    if (pt) this.options.onJumpCamera?.(pt, label);
                },
            }, label) as HTMLButtonElement;
        };

        this.jumpBtns = {
            blueBase: makeJumpBtn('Blue Base', () => this.lastSnapshot?.blue.basePos ?? null),
            battle: makeJumpBtn('Frontline', () => this.lastSnapshot?.battlePos ?? null),
            redBase: makeJumpBtn('Red Base', () => this.lastSnapshot?.red.basePos ?? null),
            blueHero: makeJumpBtn('Blue Hero', () => this.lastSnapshot?.blue.hero ? { x: this.lastSnapshot.blue.hero.x, y: this.lastSnapshot.blue.hero.y } : null),
            redHero: makeJumpBtn('Red Hero', () => this.lastSnapshot?.red.hero ? { x: this.lastSnapshot.red.hero.x, y: this.lastSnapshot.red.hero.y } : null),
        };

        this.collapseBtn = h('button', {
            type: 'button',
            className: 'spec-hud-toggle-btn',
            title: 'Toggle army comparison breakdown',
            onClick: () => this.setCollapsed(!this.isCollapsed),
        }, 'Hide Stats') as HTMLButtonElement;

        const controlsBar = h('div', { className: 'spec-hud-toolbar' },
            h('div', { className: 'spec-hud-group', role: 'group', attrs: { 'aria-label': 'Vision perspective' } },
                h('span', { className: 'spec-hud-label' }, 'Vision'),
                this.visionBtns.god,
                this.visionBtns.p1,
                this.visionBtns.p2,
            ),
            h('div', { className: 'spec-hud-group', role: 'group', attrs: { 'aria-label': 'Camera shortcuts' } },
                h('span', { className: 'spec-hud-label' }, 'Cam'),
                this.jumpBtns.blueBase,
                this.jumpBtns.battle,
                this.jumpBtns.redBase,
                this.jumpBtns.blueHero,
                this.jumpBtns.redHero,
            ),
            this.collapseBtn,
        );

        this.blueHeaderEl = h('div', { className: 'spec-hud-side-title blue' }, 'BLUE');
        this.redHeaderEl = h('div', { className: 'spec-hud-side-title red' }, 'RED');

        this.powerBlueFill = h('div', { className: 'spec-hud-power-fill blue', style: 'width: 50%;' });
        this.powerRedFill = h('div', { className: 'spec-hud-power-fill red', style: 'width: 50%;' });
        this.powerBlueLabel = h('span', { className: 'spec-hud-power-pct blue' }, '50%');
        this.powerRedLabel = h('span', { className: 'spec-hud-power-pct red' }, '50%');

        const powerBarRow = h('div', { className: 'spec-hud-power-row' },
            this.powerBlueLabel,
            h('div', { className: 'spec-hud-power-track', title: 'Live combat army power balance' },
                this.powerBlueFill,
                this.powerRedFill,
            ),
            this.powerRedLabel,
        );

        this.metricsGridEl = h('div', { className: 'spec-hud-metrics-grid' });

        this.bodyEl = h('div', { className: 'spec-hud-body' },
            h('div', { className: 'spec-hud-headers' },
                this.blueHeaderEl,
                h('span', { className: 'spec-hud-vs-label' }, 'ARMY COMPARISON'),
                this.redHeaderEl,
            ),
            powerBarRow,
            this.metricsGridEl,
        );

        const placementClass = options.placement === 'replay' ? 'placement-replay' : 'placement-spectator';
        this.rootEl = h('div', {
            className: `spec-army-hud ${placementClass} hidden`,
            role: 'region',
            attrs: { 'aria-label': 'Spectator Vision and Army Comparison' },
        }, controlsBar, this.bodyEl);

        const parent = options.container || (typeof document !== 'undefined' ? document.body : null);
        if (parent) {
            parent.appendChild(this.rootEl);
        }
    }

    public setVisible(visible: boolean): void {
        if (this.isVisible === visible) return;
        this.isVisible = visible;
        if (visible) {
            this.rootEl.classList.remove('hidden');
        } else {
            this.rootEl.classList.add('hidden');
        }
    }

    public setPlacement(placement: 'spectator' | 'replay'): void {
        this.rootEl.classList.remove('placement-spectator', 'placement-replay');
        this.rootEl.classList.add(placement === 'replay' ? 'placement-replay' : 'placement-spectator');
    }

    public setCollapsed(collapsed: boolean): void {
        this.isCollapsed = collapsed;
        if (collapsed) {
            this.bodyEl.classList.add('hidden');
            this.collapseBtn.textContent = 'Show Stats';
        } else {
            this.bodyEl.classList.remove('hidden');
            this.collapseBtn.textContent = 'Hide Stats';
        }
    }

    public getCollapsed(): boolean {
        return this.isCollapsed;
    }

    public setActiveVisionButton(mode: SpectatorVisionMode): void {
        (Object.keys(this.visionBtns) as SpectatorVisionMode[]).forEach((key) => {
            const btn = this.visionBtns[key];
            const active = key === mode;
            if (active) btn.classList.add('active');
            else btn.classList.remove('active');
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    public update(snapshot: SpectatorComparisonSnapshot): void {
        this.lastSnapshot = snapshot;
        this.setActiveVisionButton(snapshot.visionMode);

        // Update camera jump availability
        this.jumpBtns.blueBase.disabled = !snapshot.blue.basePos;
        this.jumpBtns.battle.disabled = !snapshot.battlePos;
        this.jumpBtns.redBase.disabled = !snapshot.red.basePos;
        this.jumpBtns.blueHero.disabled = !snapshot.blue.hero;
        this.jumpBtns.redHero.disabled = !snapshot.red.hero;

        if (this.isCollapsed) return;

        const blueHeroTxt = snapshot.blue.hero
            ? ` · Hero Lv ${snapshot.blue.hero.level} (${snapshot.blue.hero.hpPct}%)`
            : '';
        const redHeroTxt = snapshot.red.hero
            ? ` · Hero Lv ${snapshot.red.hero.level} (${snapshot.red.hero.hpPct}%)`
            : '';

        this.blueHeaderEl.textContent = `BLUE · ${snapshot.blue.factionName}${blueHeroTxt}`;
        this.redHeaderEl.textContent = `RED · ${snapshot.red.factionName}${redHeroTxt}`;

        const bluePct = Math.max(0, Math.min(100, snapshot.powerShareBluePct));
        const redPct = 100 - bluePct;
        this.powerBlueFill.style.width = `${bluePct}%`;
        this.powerRedFill.style.width = `${redPct}%`;
        this.powerBlueLabel.textContent = `BLUE ${bluePct}%`;
        this.powerRedLabel.textContent = `${redPct}% RED`;

        const rows: Array<{
            label: string;
            blueText: string;
            redText: string;
            blueVal: number;
            redVal: number;
        }> = [
            {
                label: 'Gold',
                blueText: formatCompact(snapshot.blue.gold),
                redText: formatCompact(snapshot.red.gold),
                blueVal: snapshot.blue.gold,
                redVal: snapshot.red.gold,
            },
            {
                label: 'Wood',
                blueText: formatCompact(snapshot.blue.wood),
                redText: formatCompact(snapshot.red.wood),
                blueVal: snapshot.blue.wood,
                redVal: snapshot.red.wood,
            },
            {
                label: 'Supply',
                blueText: `${snapshot.blue.pop}/${snapshot.blue.maxPop}`,
                redText: `${snapshot.red.pop}/${snapshot.red.maxPop}`,
                blueVal: snapshot.blue.pop,
                redVal: snapshot.red.pop,
            },
            {
                label: 'Workers',
                blueText: `${snapshot.blue.workers}`,
                redText: `${snapshot.red.workers}`,
                blueVal: snapshot.blue.workers,
                redVal: snapshot.red.workers,
            },
            {
                label: 'Army',
                blueText: `${snapshot.blue.combatUnits}`,
                redText: `${snapshot.red.combatUnits}`,
                blueVal: snapshot.blue.combatUnits,
                redVal: snapshot.red.combatUnits,
            },
            {
                label: 'Power',
                blueText: formatCompact(snapshot.blue.armyValue),
                redText: formatCompact(snapshot.red.armyValue),
                blueVal: snapshot.blue.armyValue,
                redVal: snapshot.red.armyValue,
            },
            {
                label: 'Bldgs',
                blueText: `${snapshot.blue.buildings}`,
                redText: `${snapshot.red.buildings}`,
                blueVal: snapshot.blue.buildings,
                redVal: snapshot.red.buildings,
            },
            {
                label: 'Kills',
                blueText: `${snapshot.blue.kills}`,
                redText: `${snapshot.red.kills}`,
                blueVal: snapshot.blue.kills,
                redVal: snapshot.red.kills,
            },
        ];

        const cells = rows.map((row) => {
            const blueLeads = row.blueVal > row.redVal;
            const redLeads = row.redVal > row.blueVal;
            return h('div', { className: 'spec-hud-metric-cell' },
                h('div', { className: 'spec-hud-metric-label' }, row.label),
                h('div', { className: 'spec-hud-metric-values' },
                    h('span', { className: `spec-hud-val blue${blueLeads ? ' leading' : ''}` },
                        blueLeads ? `▸${row.blueText}` : row.blueText,
                    ),
                    h('span', { className: 'spec-hud-val-sep' }, '/'),
                    h('span', { className: `spec-hud-val red${redLeads ? ' leading' : ''}` },
                        redLeads ? `${row.redText}◂` : row.redText,
                    ),
                ),
            );
        });

        this.metricsGridEl.replaceChildren(...cells);
    }

    public destroy(): void {
        this.rootEl.remove();
    }
}
