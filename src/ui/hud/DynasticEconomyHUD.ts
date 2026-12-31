import {
    CityStates,
    Combat,
    DynasticAgeState,
    MajorDiplomacy,
    Masks,
} from '../../ecs/Components';
import {
    LANDMARK_DATABASE,
    type LandmarkDef,
} from '../../dynastic/DynasticManager';
import {
    CITY_STATE_PERK_META,
    getFactionSuzeraintySummary,
} from '../../diplomacy/CityStateManager';
import type { BattlefieldAlert } from '../../core/BattlefieldAlerts';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export interface DynasticEconomyGameAdapter {
    localPlayerIndex?: number;
    resources: number;
    wood: number;
    stone: number;
    food: number;
    aiResources?: number;
    aiWood?: number;
    aiStone?: number;
    aiFood?: number;
    gameTime?: number;
    dynasticManager?: {
        getAgeName(age: number): string;
        getAgeUpCost(targetAge: number): { food: number; gold: number; wood: number; stone: number };
        getWonderCost(): { food: number; gold: number; wood: number; stone: number };
        getActiveLandmarks?(faction: number): LandmarkDef[];
    };
    economyManager?: {
        tradeRoutes: readonly {
            caravanId: number;
            faction: number;
            tier: 1 | 2 | 3;
            profitPerTrip: number;
            status: 'Outbound' | 'Returning';
        }[];
        activeFutures: readonly {
            faction: number;
            commodity: string;
            type: 'long' | 'short';
            timeRemaining: number;
        }[];
        supplyLineCollapseTimer: Float32Array;
        getTradeBonuses?(faction: number): {
            profitBonusPct: number;
            marketDiscountPct: number;
            tariffSurchargePct: number;
        };
    };
    alerts?: {
        getActive?(nowSec: number): readonly BattlefieldAlert[];
    };
}

export interface CityStateHudEntry {
    id: number;
    type: 'centaur' | 'goblin' | 'troll';
    name: string;
    shortName: string;
    perkTitle: string;
    perkShort: string;
    accentColor: string;
    icon: string;
    x: number;
    y: number;
    playerInfluence: number;
    aiInfluence: number;
    suzerainState: 'player' | 'enemy' | 'neutral';
    isPuppet: boolean;
    tributeRemainingSec: number;
    tributePct: number;
    tributeGold: number;
    tributeWood: number;
    callToArmsCooldown: number;
    canCallToArms: boolean;
    canGiftGold: boolean;
}

export interface DynasticEconomySnapshot {
    localPlayer: number;
    currentAge: number;
    ageName: string;
    nextAge: number | null;
    nextCost: { food: number; gold: number; wood: number; stone: number };
    canAffordNext: boolean;
    readinessPct: number;
    hasWonder: boolean;
    activeLandmarks: LandmarkDef[];
    victoryCountdown: {
        kind: 'wonder' | 'sacred';
        ownerIsLocal: boolean;
        remainingSec: number;
    } | null;
    cityStates: CityStateHudEntry[];
    suzerainCount: number;
    tributeGoldPerCycle: number;
    tributeWoodPerCycle: number;
    activeCaravans: number;
    totalProfitPerTrip: number;
    activeFuturesCount: number;
    profitBonusPct: number;
    marketDiscountPct: number;
    tariffSurchargePct: number;
    supplyCollapseRemaining: number;
    napRemainingSec: number;
    extortionDemanded: number;
    extortionRemainingSec: number;
    latestTradeAlert: BattlefieldAlert | null;
}

export interface DynasticEconomyHUDCallbacks {
    onOpenAgeModal?: () => void;
    onOpenDiplomacyModal?: () => void;
    onOpenMarketModal?: () => void;
    onFocusPosition?: (x: number, y: number) => void;
    onGiftCityStateGold?: (cityStateId: number) => void;
    onCallCityStateToArms?: (cityStateId: number) => void;
    onPayExtortion?: () => void;
    onRejectExtortion?: () => void;
}

export interface DynasticEconomyHUDOptions extends DynasticEconomyHUDCallbacks {
    container?: HTMLElement | null;
}

const DEFAULT_AGE_NAMES: Record<number, string> = {
    1: 'Age I (Discovery)',
    2: 'Age II (Feudal)',
    3: 'Age III (Castle)',
    4: 'Age IV (Imperial)',
};

const DEFAULT_AGE_COSTS: Record<number, { food: number; gold: number; wood: number; stone: number }> = {
    2: { food: 400, gold: 200, wood: 0, stone: 0 },
    3: { food: 1200, gold: 600, wood: 0, stone: 0 },
    4: { food: 2400, gold: 1200, wood: 0, stone: 0 },
};

const DEFAULT_WONDER_COST = { food: 0, gold: 3000, wood: 3000, stone: 3000 };
const TRIBUTE_CYCLE_SEC = 45;
const ROMAN_AGES = ['I', 'II', 'III', 'IV'] as const;

function formatTimerMMSS(sec: number): string {
    const clamped = Math.max(0, Math.ceil(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
}

function getPoolFor(game: DynasticEconomyGameAdapter, player: number) {
    if (player === 0) {
        return {
            gold: game.resources || 0,
            wood: game.wood || 0,
            stone: game.stone || 0,
            food: game.food || 0,
        };
    }
    return {
        gold: game.aiResources ?? game.resources ?? 0,
        wood: game.aiWood ?? game.wood ?? 0,
        stone: game.aiStone ?? game.stone ?? 0,
        food: game.aiFood ?? game.food ?? 0,
    };
}

/**
 * Pure snapshot collector uniting Dynastic Age progress, Landmarks,
 * City-State Suzerainty/Tribute timers, Trade Caravans, and live Economy Alerts.
 */
export function collectDynasticEconomySnapshot(game: DynasticEconomyGameAdapter): DynasticEconomySnapshot {
    const me = game.localPlayerIndex ?? 0;
    const pool = getPoolFor(game, me);
    const dm = game.dynasticManager;
    const em = game.economyManager;

    const currentAge = Math.max(1, Math.min(4, DynasticAgeState.currentAge[me] || 1));
    const ageName = dm ? dm.getAgeName(currentAge) : (DEFAULT_AGE_NAMES[currentAge] || `Age ${currentAge}`);
    const nextAge = currentAge < 4 ? currentAge + 1 : null;

    const wonderId = DynasticAgeState.wonderEntityId[me];
    const hasWonder = wonderId !== -1 && wonderId !== undefined && Masks[wonderId] !== 0 && Combat.hp[wonderId] > 0;

    let nextCost = { food: 0, gold: 0, wood: 0, stone: 0 };
    let canAffordNext = false;
    let readinessPct = 100;

    if (nextAge !== null) {
        nextCost = dm ? dm.getAgeUpCost(nextAge) : (DEFAULT_AGE_COSTS[nextAge] || { food: 0, gold: 0, wood: 0, stone: 0 });
        canAffordNext = pool.food >= nextCost.food && pool.gold >= nextCost.gold;
        const fPct = nextCost.food > 0 ? Math.min(1, pool.food / nextCost.food) : 1;
        const gPct = nextCost.gold > 0 ? Math.min(1, pool.gold / nextCost.gold) : 1;
        readinessPct = Math.round(((fPct + gPct) / 2) * 100);
    } else if (!hasWonder) {
        nextCost = dm ? dm.getWonderCost() : DEFAULT_WONDER_COST;
        canAffordNext = pool.gold >= nextCost.gold && pool.wood >= nextCost.wood && pool.stone >= nextCost.stone;
        const gPct = nextCost.gold > 0 ? Math.min(1, pool.gold / nextCost.gold) : 1;
        const wPct = nextCost.wood > 0 ? Math.min(1, pool.wood / nextCost.wood) : 1;
        const sPct = nextCost.stone > 0 ? Math.min(1, pool.stone / nextCost.stone) : 1;
        readinessPct = Math.round(((gPct + wPct + sPct) / 3) * 100);
    }

    const activeLandmarks: LandmarkDef[] = dm?.getActiveLandmarks
        ? dm.getActiveLandmarks(me)
        : [
            DynasticAgeState.landmarkChoice1[me],
            DynasticAgeState.landmarkChoice2[me],
            DynasticAgeState.landmarkChoice3[me],
        ]
            .map((id) => LANDMARK_DATABASE[id])
            .filter((d): d is LandmarkDef => !!d);

    let victoryCountdown: DynasticEconomySnapshot['victoryCountdown'] = null;
    for (let f = 0; f < 4; f++) {
        if (DynasticAgeState.wonderVictoryTimer[f] > 0) {
            victoryCountdown = {
                kind: 'wonder',
                ownerIsLocal: f === me,
                remainingSec: DynasticAgeState.wonderVictoryTimer[f],
            };
            break;
        }
        if (DynasticAgeState.sacredSiteVictoryTimer[f] > 0) {
            victoryCountdown = {
                kind: 'sacred',
                ownerIsLocal: f === me,
                remainingSec: DynasticAgeState.sacredSiteVictoryTimer[f],
            };
            break;
        }
    }

    const cityStates: CityStateHudEntry[] = [];
    for (const cs of CityStates) {
        if (cs.isRazed) continue;
        const meta = CITY_STATE_PERK_META[cs.type];
        const suzerainState: 'player' | 'enemy' | 'neutral' = cs.suzerain === me
            ? 'player'
            : (cs.suzerain === 1 - me ? 'enemy' : 'neutral');
        const tributeRemainingSec = Math.max(0, cs.tradeTributeTimer);
        const tributePct = Math.max(0, Math.min(100, ((TRIBUTE_CYCLE_SEC - tributeRemainingSec) / TRIBUTE_CYCLE_SEC) * 100));
        const cd = Math.max(0, cs.callToArmsCooldown);

        cityStates.push({
            id: cs.id,
            type: cs.type,
            name: cs.name,
            shortName: meta.shortName,
            perkTitle: meta.perkTitle,
            perkShort: meta.perkShort,
            accentColor: meta.accentColor,
            icon: meta.icon,
            x: cs.x,
            y: cs.y,
            playerInfluence: me === 0 ? cs.playerInfluence : cs.aiInfluence,
            aiInfluence: me === 0 ? cs.aiInfluence : cs.playerInfluence,
            suzerainState,
            isPuppet: cs.isPuppet,
            tributeRemainingSec,
            tributePct,
            tributeGold: meta.tributeGold,
            tributeWood: meta.tributeWood,
            callToArmsCooldown: cd,
            canCallToArms: suzerainState === 'player' && cd <= 0,
            canGiftGold: pool.gold >= 100,
        });
    }

    const suzSummary = getFactionSuzeraintySummary(me);

    let activeCaravans = 0;
    let totalProfitPerTrip = 0;
    let activeFuturesCount = 0;
    let profitBonusPct = DynasticAgeState.landmarkChoice1[me] === 170 ? 0.15 : 0;
    let marketDiscountPct = suzSummary.hasTradeMonopoly ? 0.20 : 0;
    let tariffSurchargePct = 0;
    let supplyCollapseRemaining = 0;

    if (em) {
        for (const r of em.tradeRoutes) {
            if (r.faction === me) {
                activeCaravans++;
                totalProfitPerTrip += r.profitPerTrip;
            }
        }
        for (const f of em.activeFutures) {
            if (f.faction === me) activeFuturesCount++;
        }
        if (em.getTradeBonuses) {
            const b = em.getTradeBonuses(me);
            profitBonusPct = b.profitBonusPct;
            marketDiscountPct = b.marketDiscountPct;
            tariffSurchargePct = b.tariffSurchargePct;
        }
        supplyCollapseRemaining = Math.max(0, em.supplyLineCollapseTimer?.[me] || 0);
    }

    let latestTradeAlert: BattlefieldAlert | null = null;
    if (game.alerts?.getActive) {
        const activeAlerts = game.alerts.getActive(game.gameTime || 0);
        for (const a of activeAlerts) {
            if (
                a.category === 'economy' ||
                (a.category === 'objective' && /Suzerain|Pact|Wonder/i.test(a.title)) ||
                (a.category === 'upgrade' && /Age/i.test(a.title))
            ) {
                latestTradeAlert = a;
                break;
            }
        }
    }

    return {
        localPlayer: me,
        currentAge,
        ageName,
        nextAge,
        nextCost,
        canAffordNext,
        readinessPct,
        hasWonder,
        activeLandmarks,
        victoryCountdown,
        cityStates,
        suzerainCount: suzSummary.suzerainCount,
        tributeGoldPerCycle: suzSummary.tributeGoldPerCycle,
        tributeWoodPerCycle: suzSummary.tributeWoodPerCycle,
        activeCaravans,
        totalProfitPerTrip,
        activeFuturesCount,
        profitBonusPct,
        marketDiscountPct,
        tariffSurchargePct,
        supplyCollapseRemaining,
        napRemainingSec: Math.max(0, MajorDiplomacy.napTimer || 0),
        extortionDemanded: me === 0 ? (MajorDiplomacy.tributeDemanded || 0) : 0,
        extortionRemainingSec: me === 0 ? Math.max(0, MajorDiplomacy.tributeDemandTimer || 0) : 0,
        latestTradeAlert,
    };
}

/**
 * Dynastic Age Progress Strip, City-State Suzerainty & Tribute Tracker,
 * and Live Trade Economy HUD.
 * Built with pure DOM helpers (zero innerHTML) and signature-diffed rendering.
 */
export class DynasticEconomyHUD {
    private root: HTMLElement;
    private callbacks: DynasticEconomyHUDCallbacks;
    private visible: boolean = false;
    private collapsed: boolean = false;
    private lastSignature: string = '';
    private lastSnapshot: DynasticEconomySnapshot | null = null;

    constructor(options: DynasticEconomyHUDOptions = {}) {
        this.callbacks = options;
        this.root = h('section', {
            id: 'dynastic-economy-hud',
            className: 'deh-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Dynastic Age, City-State Suzerainty, and Trade Economy' },
        });
        const mount = options.container ?? (typeof document !== 'undefined' ? document.body : null);
        if (mount) mount.appendChild(this.root);
    }

    public getElement(): HTMLElement {
        return this.root;
    }

    public getLastSnapshot(): DynasticEconomySnapshot | null {
        return this.lastSnapshot;
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (!visible) {
            this.root.classList.add('hidden');
            this.lastSignature = '';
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
        this.lastSignature = '';
        if (this.visible && this.lastSnapshot) {
            this.render(this.lastSnapshot);
        }
    }

    public update(game: DynasticEconomyGameAdapter): void {
        if (!this.visible) return;
        const snap = collectDynasticEconomySnapshot(game);
        this.lastSnapshot = snap;
        this.root.classList.remove('hidden');

        const sig = this.computeSignature(snap);
        if (sig === this.lastSignature) return;
        this.lastSignature = sig;
        this.render(snap);
    }

    private computeSignature(s: DynasticEconomySnapshot): string {
        const csSig = s.cityStates
            .map((c) => `${c.id}:${c.suzerainState}:${c.playerInfluence}:${c.aiInfluence}:${Math.ceil(c.tributeRemainingSec)}:${Math.ceil(c.callToArmsCooldown)}:${c.canGiftGold ? 1 : 0}`)
            .join('|');
        const lmSig = s.activeLandmarks.map((l) => l.unitType).join(',');
        const vSig = s.victoryCountdown
            ? `${s.victoryCountdown.kind}:${s.victoryCountdown.ownerIsLocal ? 1 : 0}:${Math.ceil(s.victoryCountdown.remainingSec)}`
            : 'none';
        const alertSig = s.latestTradeAlert ? `${s.latestTradeAlert.id}:${s.latestTradeAlert.count}` : 'none';
        return [
            this.collapsed ? 1 : 0,
            s.currentAge,
            s.canAffordNext ? 1 : 0,
            s.readinessPct,
            s.hasWonder ? 1 : 0,
            lmSig,
            vSig,
            csSig,
            s.activeCaravans,
            s.totalProfitPerTrip,
            s.activeFuturesCount,
            Math.round(s.profitBonusPct * 100),
            Math.round(s.marketDiscountPct * 100),
            Math.round(s.tariffSurchargePct * 100),
            Math.ceil(s.supplyCollapseRemaining),
            Math.ceil(s.napRemainingSec),
            s.extortionDemanded,
            Math.ceil(s.extortionRemainingSec),
            alertSig,
        ].join('#');
    }

    private render(snap: DynasticEconomySnapshot): void {
        const collapseBtn = h('button', {
            type: 'button',
            className: 'deh-collapse-btn',
            title: this.collapsed ? 'Expand Dynastic & Trade Strip' : 'Compact Dynastic & Trade Strip',
            attrs: {
                'aria-expanded': this.collapsed ? 'false' : 'true',
                'data-deh-action': 'toggle-collapse',
            },
            onClick: () => this.setCollapsed(!this.collapsed),
        }, this.collapsed ? 'Expand' : 'Compact');

        // 1. Dynastic Age Stepper (I - II - III - IV)
        const ageSteps = ROMAN_AGES.map((roman, idx) => {
            const ageNum = idx + 1;
            const isCurrent = ageNum === snap.currentAge;
            const isDone = ageNum < snap.currentAge;
            const lm = ageNum >= 2 ? snap.activeLandmarks.find((l) => l.toAge === ageNum) : null;
            return h('span', {
                className: `deh-age-node${isCurrent ? ' is-current' : ''}${isDone ? ' is-done' : ''}`,
                title: lm
                    ? `Age ${roman}: ${lm.name} — ${lm.perkSummary}`
                    : `Age ${roman}${isCurrent ? ' (Current)' : ''}`,
            }, roman);
        });

        let ageActionLabel = 'Age IV Peak';
        let ageActionTitle = 'Inspect Dynastic Landmarks & Wonder';
        if (snap.nextAge !== null) {
            ageActionLabel = snap.canAffordNext
                ? `Advance Age ${ROMAN_AGES[snap.nextAge - 1]}`
                : `Age ${ROMAN_AGES[snap.nextAge - 1]} ${snap.readinessPct}%`;
            ageActionTitle = `Advance to Age ${ROMAN_AGES[snap.nextAge - 1]} (${snap.nextCost.food} Food, ${snap.nextCost.gold} Gold)`;
        } else if (!snap.hasWonder) {
            ageActionLabel = snap.canAffordNext
                ? 'Build Wonder'
                : `Wonder ${snap.readinessPct}%`;
            ageActionTitle = `Construct Monumental Wonder (${snap.nextCost.gold}g, ${snap.nextCost.wood}w, ${snap.nextCost.stone}s)`;
        } else {
            ageActionLabel = 'Wonder Active';
        }

        const ageAdvanceBtn = h('button', {
            type: 'button',
            className: `deh-age-cta${snap.canAffordNext ? ' is-ready' : ''}`,
            title: ageActionTitle,
            attrs: { 'data-deh-action': 'open-age' },
            onClick: () => this.callbacks.onOpenAgeModal?.(),
        },
            lucideIcon('crown', 'width:12px;height:12px;'),
            h('span', null, ageActionLabel),
        );

        const topRow = h('div', { className: 'deh-top-row' },
            h('div', { className: 'deh-age-block' },
                h('div', { className: 'deh-age-stepper' }, ...ageSteps),
                snap.nextAge !== null || !snap.hasWonder
                    ? h('div', { className: 'deh-age-progress-track', title: ageActionTitle },
                        h('div', {
                            className: `deh-age-progress-fill${snap.canAffordNext ? ' is-ready' : ''}`,
                            style: `width:${snap.readinessPct}%;`,
                        }),
                    )
                    : null,
                ageAdvanceBtn,
            ),
            h('div', { className: 'deh-quick-stats' },
                h('button', {
                    type: 'button',
                    className: `deh-mini-btn${snap.supplyCollapseRemaining > 0 ? ' is-danger' : ''}`,
                    title: `Active Trade Caravans (${snap.activeCaravans}) · +${snap.totalProfitPerTrip}g/trip · Click to open Commodity Exchange`,
                    attrs: { 'data-deh-action': 'open-market' },
                    onClick: () => this.callbacks.onOpenMarketModal?.(),
                },
                    lucideIcon('trending-up', 'width:12px;height:12px;'),
                    h('span', null,
                        snap.activeCaravans > 0
                            ? `${snap.activeCaravans} Convoy${snap.activeCaravans > 1 ? 's' : ''} (+${snap.totalProfitPerTrip}g)`
                            : 'Market',
                    ),
                ),
                h('button', {
                    type: 'button',
                    className: `deh-mini-btn${snap.extortionDemanded > 0 ? ' is-danger' : (snap.suzerainCount > 0 ? ' is-suzerain' : '')}`,
                    title: `City-State Suzerainty (${snap.suzerainCount}/${snap.cityStates.length}) · Click to open Diplomacy`,
                    attrs: { 'data-deh-action': 'open-diplomacy' },
                    onClick: () => this.callbacks.onOpenDiplomacyModal?.(),
                },
                    lucideIcon('landmark', 'width:12px;height:12px;'),
                    h('span', null, `Vassals ${snap.suzerainCount}/${snap.cityStates.length}`),
                ),
                collapseBtn,
            ),
        );

        if (this.collapsed) {
            this.root.classList.add('is-compact');
            this.root.replaceChildren(topRow);
            refreshIcons(this.root);
            return;
        }
        this.root.classList.remove('is-compact');

        const sections: HTMLElement[] = [topRow];

        // 2. Urgent Banner Row (Victory Countdown, Extortion Demand, Supply Collapse, or Active NAP)
        const urgentItems: HTMLElement[] = [];
        if (snap.victoryCountdown) {
            const vc = snap.victoryCountdown;
            urgentItems.push(
                h('div', { className: `deh-banner ${vc.ownerIsLocal ? 'is-gold' : 'is-danger'}`, role: 'status' },
                    lucideIcon(vc.kind === 'wonder' ? 'crown' : 'flag', 'width:13px;height:13px;'),
                    h('span', { className: 'deh-banner-text' },
                        vc.kind === 'wonder'
                            ? (vc.ownerIsLocal ? 'Wonder Victory Defense' : 'Enemy Wonder Victory')
                            : (vc.ownerIsLocal ? 'Sacred Sites Dominance' : 'Enemy Sacred Dominance'),
                    ),
                    h('span', { className: 'deh-banner-timer' }, formatTimerMMSS(vc.remainingSec)),
                ),
            );
        }

        if (snap.extortionDemanded > 0) {
            urgentItems.push(
                h('div', { className: 'deh-banner is-danger', role: 'alert' },
                    lucideIcon('alert-triangle', 'width:13px;height:13px;'),
                    h('span', { className: 'deh-banner-text' }, `Tribute Demand: ${snap.extortionDemanded}g`),
                    h('span', { className: 'deh-banner-timer' }, `${Math.ceil(snap.extortionRemainingSec)}s`),
                    h('div', { className: 'deh-banner-actions' },
                        h('button', {
                            type: 'button',
                            className: 'deh-inline-btn is-gold',
                            attrs: { 'data-deh-action': 'pay-extortion' },
                            onClick: () => this.callbacks.onPayExtortion?.(),
                        }, 'Pay'),
                        h('button', {
                            type: 'button',
                            className: 'deh-inline-btn is-danger',
                            attrs: { 'data-deh-action': 'reject-extortion' },
                            onClick: () => this.callbacks.onRejectExtortion?.(),
                        }, 'Refuse'),
                    ),
                ),
            );
        } else if (snap.napRemainingSec > 0) {
            urgentItems.push(
                h('div', { className: 'deh-banner is-peace' },
                    lucideIcon('shield', 'width:12px;height:12px;'),
                    h('span', { className: 'deh-banner-text' }, 'Non-Aggression Pact'),
                    h('span', { className: 'deh-banner-timer' }, `${Math.ceil(snap.napRemainingSec)}s`),
                ),
            );
        }

        if (snap.supplyCollapseRemaining > 0) {
            urgentItems.push(
                h('div', { className: 'deh-banner is-danger', role: 'alert' },
                    lucideIcon('flame', 'width:13px;height:13px;'),
                    h('span', { className: 'deh-banner-text' }, 'Supply Collapse (-20% Prod)'),
                    h('span', { className: 'deh-banner-timer' }, `${Math.ceil(snap.supplyCollapseRemaining)}s`),
                ),
            );
        }

        if (urgentItems.length > 0) {
            sections.push(h('div', { className: 'deh-banners' }, ...urgentItems));
        }

        // 3. Active Landmarks & Trade Perk Readout Row
        const perkBadges: HTMLElement[] = [];
        for (const lm of snap.activeLandmarks) {
            perkBadges.push(
                h('span', {
                    className: 'deh-perk-item',
                    title: `${lm.name} (${lm.focus}): ${lm.description}`,
                },
                    lucideIcon(lm.icon, 'width:11px;height:11px;'),
                    h('span', null, lm.name),
                ),
            );
        }
        if (snap.profitBonusPct > 0) {
            perkBadges.push(
                h('span', {
                    className: 'deh-perk-item is-trade',
                    title: 'Chamber of Commerce increases Caravan & Market Sale margins by +15%',
                }, `Trade +${Math.round(snap.profitBonusPct * 100)}%`),
            );
        }
        if (snap.marketDiscountPct > 0) {
            perkBadges.push(
                h('span', {
                    className: 'deh-perk-item is-suzerain',
                    title: 'Gearling Free-City Suzerainty discounts Commodity Purchases & Caravans by 20%',
                }, `Market -${Math.round(snap.marketDiscountPct * 100)}%`),
            );
        }
        if (snap.tariffSurchargePct > 0) {
            perkBadges.push(
                h('span', {
                    className: 'deh-perk-item is-danger',
                    title: 'Enemy trade tariff increases your commodity purchase costs',
                }, `Tariff +${Math.round(snap.tariffSurchargePct * 100)}%`),
            );
        }
        if (snap.activeFuturesCount > 0) {
            perkBadges.push(
                h('span', {
                    className: 'deh-perk-item is-trade',
                    title: `${snap.activeFuturesCount} active commodity futures contract(s)`,
                }, `${snap.activeFuturesCount} Futures`),
            );
        }
        if (perkBadges.length > 0) {
            sections.push(h('div', { className: 'deh-perks-row' }, ...perkBadges));
        }

        // 4. City-State Suzerainty & Tribute Tracker Cards
        if (snap.cityStates.length > 0) {
            const csNodes = snap.cityStates.map((cs) => {
                const statusLabel = cs.suzerainState === 'player'
                    ? (cs.isPuppet ? 'Puppet' : 'Suzerain')
                    : (cs.suzerainState === 'enemy' ? 'Rival' : 'Neutral');

                const tributeReadout = cs.suzerainState === 'player'
                    ? `+${cs.tributeGold}g/${Math.ceil(cs.tributeRemainingSec)}s`
                    : `${cs.playerInfluence}/70 Inf`;

                return h('div', {
                    className: `deh-cs-card is-${cs.suzerainState}`,
                    style: `--cs-accent:${cs.accentColor};`,
                },
                    h('button', {
                        type: 'button',
                        className: 'deh-cs-focus',
                        title: `${cs.name} — ${cs.perkTitle}: ${cs.perkShort}\nClick to pan camera to stronghold`,
                        attrs: { 'data-cs-focus': String(cs.id) },
                        onClick: () => this.callbacks.onFocusPosition?.(cs.x, cs.y),
                    },
                        h('div', { className: 'deh-cs-head' },
                            lucideIcon(cs.icon, `width:12px;height:12px;color:${cs.accentColor};`),
                            h('span', { className: 'deh-cs-name' }, cs.shortName),
                            h('span', { className: `deh-cs-state is-${cs.suzerainState}` }, statusLabel),
                        ),
                        h('div', { className: 'deh-cs-bars' },
                            h('div', {
                                className: 'deh-cs-inf-track',
                                title: `Influence: You ${cs.playerInfluence} vs Rival ${cs.aiInfluence} (Need 70 & +10 lead for Suzerain)`,
                            },
                                h('div', { className: 'deh-cs-inf-player', style: `width:${Math.min(100, cs.playerInfluence)}%;` }),
                                h('div', { className: 'deh-cs-inf-enemy', style: `width:${Math.min(100, cs.aiInfluence)}%;` }),
                                h('span', { className: 'deh-cs-inf-mark', style: 'left:70%;' }),
                            ),
                            cs.suzerainState === 'player'
                                ? h('div', {
                                    className: 'deh-cs-trib-track',
                                    title: `Next tribute (+${cs.tributeGold}g, +${cs.tributeWood}w) in ${Math.ceil(cs.tributeRemainingSec)}s`,
                                },
                                    h('div', { className: 'deh-cs-trib-fill', style: `width:${cs.tributePct.toFixed(1)}%;` }),
                                )
                                : null,
                        ),
                        h('div', { className: 'deh-cs-meta' },
                            h('span', { className: 'deh-cs-perk' }, cs.perkShort),
                            h('span', { className: 'deh-cs-timer' }, tributeReadout),
                        ),
                    ),
                    h('div', { className: 'deh-cs-actions' },
                        h('button', {
                            type: 'button',
                            className: 'deh-cs-btn',
                            disabled: !cs.canGiftGold,
                            title: 'Send 100g Tribute (+25 Influence)',
                            attrs: { 'data-cs-gift': String(cs.id) },
                            onClick: () => this.callbacks.onGiftCityStateGold?.(cs.id),
                        }, '+100g'),
                        cs.suzerainState === 'player'
                            ? h('button', {
                                type: 'button',
                                className: `deh-cs-btn is-levy${cs.canCallToArms ? ' is-ready' : ''}`,
                                disabled: !cs.canCallToArms,
                                title: cs.canCallToArms
                                    ? `Call ${cs.shortName} to Arms (4 allied troops march on enemy base)`
                                    : `Call to Arms ready in ${Math.ceil(cs.callToArmsCooldown)}s`,
                                attrs: { 'data-cs-levy': String(cs.id) },
                                onClick: () => this.callbacks.onCallCityStateToArms?.(cs.id),
                            }, cs.canCallToArms ? 'Levy' : `${Math.ceil(cs.callToArmsCooldown)}s`)
                            : null,
                    ),
                );
            });

            sections.push(h('div', { className: 'deh-cs-grid' }, ...csNodes));
        }

        // 5. Latest Trade / Tribute Alert Ticker (click-to-pan)
        if (snap.latestTradeAlert) {
            const alert = snap.latestTradeAlert;
            sections.push(
                h('button', {
                    type: 'button',
                    className: `deh-alert-ticker is-${alert.priority}`,
                    title: `${alert.title}: ${alert.detail} (Click to pan camera)`,
                    attrs: { 'data-deh-action': 'focus-trade-alert' },
                    onClick: () => this.callbacks.onFocusPosition?.(alert.x, alert.y),
                },
                    lucideIcon(alert.priority === 'critical' ? 'alert-triangle' : 'bell', 'width:12px;height:12px;'),
                    h('span', { className: 'deh-alert-title' }, alert.title),
                    h('span', { className: 'deh-alert-detail' }, alert.detail),
                ),
            );
        }

        this.root.replaceChildren(...sections);
        refreshIcons(this.root);
    }

    public destroy(): void {
        this.root.remove();
    }
}
