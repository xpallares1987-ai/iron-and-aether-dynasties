import { GameConfig } from '../../config/GameConfig';
import type { NavalFleetSummary } from '../../combat/NavalManager';
import type { AerialFleetSummary } from '../../combat/AerialFleetManager';
import type { SubterraneanSummary } from '../../combat/SubterraneanManager';
import {
    ESPIONAGE_TECH_META,
    type CovertOpsSummary,
    type EspionageTechId,
} from '../../combat/EspionageManager';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export type AdmiraltyDomainTab = 'fleet' | 'airdeep' | 'covert';

export interface AdmiraltyCovertGameAdapter {
    localPlayerIndex?: number;
    resources?: number;
    wood?: number;
    stone?: number;
    aiResources?: number;
    aiWood?: number;
    aiStone?: number;
    navalManager?: {
        getNavalSummary(faction: number): NavalFleetSummary;
    };
    combatManager?: {
        getAerialSummary?(faction: number): AerialFleetSummary;
        getSubterraneanSummary?(faction: number): SubterraneanSummary;
        getCovertOpsSummary?(faction: number): CovertOpsSummary;
    };
}

export interface EspionageTechAvailability {
    id: EspionageTechId;
    label: string;
    shortDesc: string;
    researched: boolean;
    gold: number;
    wood: number;
    stone: number;
    canResearch: boolean;
}

export interface AdmiraltyCovertSnapshot {
    localPlayer: number;
    naval: NavalFleetSummary;
    aerial: AerialFleetSummary;
    subterranean: SubterraneanSummary;
    covert: CovertOpsSummary;
    techs: EspionageTechAvailability[];
    totalAssets: number;
    hasUrgentAlert: boolean;
    urgentAlertLabel: string | null;
    urgentAlertPos: { x: number; y: number } | null;
    urgentAlertEntityId: number;
}

export interface AdmiraltyCovertHUDCallbacks {
    onFleetBroadside?: () => void;
    onFleetSonarSweep?: () => void;
    onCastFlagshipAbility?: (flagshipId: number) => void;
    onAerialBroadside?: () => void;
    onAerialParatroopDrop?: () => void;
    onSetBorersBurrowed?: (burrowed: boolean) => void;
    onTriggerSeismicFissures?: () => void;
    onEmergeAllTubes?: () => void;
    onSetInfiltratorsDisguised?: (disguised: boolean) => void;
    onExecuteOpportunisticSpyOps?: () => void;
    onResearchEspionageTech?: (techId: EspionageTechId) => void;
    onFocusEntity?: (entityId: number, x: number, y: number) => void;
    onFocusPosition?: (x: number, y: number, colorHex?: number) => void;
}

export interface AdmiraltyCovertHUDOptions {
    mountTo?: HTMLElement | null;
    initialTab?: AdmiraltyDomainTab;
}

const EMPTY_NAVAL: NavalFleetSummary = {
    totalShips: 0,
    flagshipCount: 0,
    flagshipReadyCount: 0,
    primaryFlagshipId: -1,
    primaryFlagshipPos: null,
    primaryFlagshipCd: 0,
    warGalleonCount: 0,
    bombardGalleassCount: 0,
    readyBombardCount: 0,
    transportCount: 0,
    embarkedTroopsCount: 0,
    pendingLandingsCount: 0,
    loadedTransportId: -1,
    loadedTransportPos: null,
    scoutSkiffCount: 0,
    readyBroadsideCount: 0,
    activeSonarCount: 0,
    readySonarCount: 0,
    seaMineCount: 0,
    dockCount: 0,
    avgSailIntegrityPct: 100,
    salvageableWreckCount: 0,
    nearestWreckPos: null,
    maelstromCount: 0,
    primaryFleetId: -1,
    primaryFleetPos: null,
};

const EMPTY_AERIAL: AerialFleetSummary = {
    skyCitadelCount: 0,
    readyBroadsideCitadels: 0,
    readyParatrooperCitadels: 0,
    primaryCitadelId: -1,
    primaryCitadelPos: null,
    carpetBomberCount: 0,
    activeBombingRuns: 0,
    primaryBomberId: -1,
    primaryBomberPos: null,
    flakCannonCount: 0,
};

const EMPTY_SUBTERRANEAN: SubterraneanSummary = {
    borerCount: 0,
    burrowedBorerCount: 0,
    primaryBorerId: -1,
    primaryBorerPos: null,
    earthShakerCount: 0,
    readyFissureCount: 0,
    primaryShakerId: -1,
    primaryShakerPos: null,
    transitTubeCount: 0,
    garrisonedTroopsCount: 0,
    loadedTubeId: -1,
    loadedTubePos: null,
};

const EMPTY_COVERT: CovertOpsSummary = {
    shadowGuildCount: 0,
    primaryGuildPos: null,
    infiltratorCount: 0,
    disguisedCount: 0,
    unmaskedCount: 0,
    firstUnmaskedId: -1,
    firstUnmaskedPos: null,
    primaryInfiltratorId: -1,
    primaryInfiltratorPos: null,
    saboteurCount: 0,
    primarySaboteurId: -1,
    primarySaboteurPos: null,
    readySiphonCount: 0,
    readyPoisonCount: 0,
    readySatchelCount: 0,
    readySabotageCount: 0,
    readyBribeCount: 0,
    activeFriendlySatchels: 0,
    nextFriendlySatchelTimer: 0,
    incomingEnemySatchels: 0,
    nearestEnemySatchelTimer: 0,
    nearestEnemySatchelPos: null,
    activePoisonedBuildings: 0,
    researchedTechs: {
        deepCover: false,
        shrapnelSatchels: false,
        nightshadeToxins: false,
        spyNetwork: false,
    },
    researchedCount: 0,
};

export function formatTechCost(gold: number, wood: number, stone: number): string {
    const parts: string[] = [];
    if (gold > 0) parts.push(`${gold}g`);
    if (wood > 0) parts.push(`${wood}w`);
    if (stone > 0) parts.push(`${stone}s`);
    return parts.join(' ');
}

export function collectAdmiraltyCovertSnapshot(
    game: AdmiraltyCovertGameAdapter,
): AdmiraltyCovertSnapshot {
    const localPlayer = game.localPlayerIndex ?? 0;
    const gold = localPlayer === 0 ? (game.resources ?? 0) : (game.aiResources ?? game.resources ?? 0);
    const wood = localPlayer === 0 ? (game.wood ?? 0) : (game.aiWood ?? game.wood ?? 0);
    const stone = localPlayer === 0 ? (game.stone ?? 0) : (game.aiStone ?? game.stone ?? 0);

    const naval = game.navalManager?.getNavalSummary(localPlayer) ?? EMPTY_NAVAL;
    const aerial = game.combatManager?.getAerialSummary?.(localPlayer) ?? EMPTY_AERIAL;
    const subterranean = game.combatManager?.getSubterraneanSummary?.(localPlayer) ?? EMPTY_SUBTERRANEAN;
    const covert = game.combatManager?.getCovertOpsSummary?.(localPlayer) ?? EMPTY_COVERT;

    const techs: EspionageTechAvailability[] = ESPIONAGE_TECH_META.map((meta) => {
        const cfg = (GameConfig.costs.upgrades[meta.id] as { gold?: number; wood?: number; stone?: number } | undefined) ?? {};
        const g = cfg.gold ?? 0;
        const w = cfg.wood ?? 0;
        const s = cfg.stone ?? 0;
        const researched = covert.researchedTechs[meta.id];
        const canResearch =
            !researched &&
            covert.shadowGuildCount > 0 &&
            gold >= g &&
            wood >= w &&
            stone >= s;
        return {
            id: meta.id,
            label: meta.label,
            shortDesc: meta.shortDesc,
            researched,
            gold: g,
            wood: w,
            stone: s,
            canResearch,
        };
    });

    const totalAssets =
        naval.totalShips +
        naval.dockCount +
        aerial.skyCitadelCount +
        aerial.carpetBomberCount +
        aerial.flakCannonCount +
        subterranean.borerCount +
        subterranean.earthShakerCount +
        subterranean.transitTubeCount +
        covert.shadowGuildCount +
        covert.infiltratorCount +
        covert.saboteurCount;

    let hasUrgentAlert = false;
    let urgentAlertLabel: string | null = null;
    let urgentAlertPos: { x: number; y: number } | null = null;
    let urgentAlertEntityId = -1;

    if (covert.incomingEnemySatchels > 0) {
        hasUrgentAlert = true;
        urgentAlertLabel = `Enemy Satchel ${Math.max(1, Math.ceil(covert.nearestEnemySatchelTimer))}s`;
        urgentAlertPos = covert.nearestEnemySatchelPos;
    } else if (covert.unmaskedCount > 0) {
        hasUrgentAlert = true;
        urgentAlertLabel = `Spy Unmasked x${covert.unmaskedCount}`;
        urgentAlertPos = covert.firstUnmaskedPos;
        urgentAlertEntityId = covert.firstUnmaskedId;
    }

    return {
        localPlayer,
        naval,
        aerial,
        subterranean,
        covert,
        techs,
        totalAssets,
        hasUrgentAlert,
        urgentAlertLabel,
        urgentAlertPos,
        urgentAlertEntityId,
    };
}

function buildSignature(
    snap: AdmiraltyCovertSnapshot,
    activeTab: AdmiraltyDomainTab,
    compact: boolean,
): string {
    const n = snap.naval;
    const a = snap.aerial;
    const s = snap.subterranean;
    const c = snap.covert;
    const techSig = snap.techs.map((t) => `${t.researched ? 2 : t.canResearch ? 1 : 0}`).join('');
    return [
        compact ? '1' : '0',
        activeTab,
        n.totalShips,
        n.flagshipCount,
        n.flagshipReadyCount,
        Math.ceil(n.primaryFlagshipCd),
        n.warGalleonCount,
        n.bombardGalleassCount,
        n.readyBombardCount,
        n.transportCount,
        n.embarkedTroopsCount,
        n.pendingLandingsCount,
        n.scoutSkiffCount,
        n.readyBroadsideCount,
        n.activeSonarCount,
        n.readySonarCount,
        n.seaMineCount,
        n.dockCount,
        n.avgSailIntegrityPct,
        n.salvageableWreckCount,
        a.skyCitadelCount,
        a.readyBroadsideCitadels,
        a.readyParatrooperCitadels,
        a.carpetBomberCount,
        a.activeBombingRuns,
        a.flakCannonCount,
        s.borerCount,
        s.burrowedBorerCount,
        s.earthShakerCount,
        s.readyFissureCount,
        s.transitTubeCount,
        s.garrisonedTroopsCount,
        c.shadowGuildCount,
        c.infiltratorCount,
        c.disguisedCount,
        c.unmaskedCount,
        c.saboteurCount,
        c.readySiphonCount,
        c.readyPoisonCount,
        c.readySatchelCount,
        c.readySabotageCount,
        c.activeFriendlySatchels,
        Math.ceil(c.nextFriendlySatchelTimer),
        c.incomingEnemySatchels,
        Math.ceil(c.nearestEnemySatchelTimer),
        c.activePoisonedBuildings,
        techSig,
    ].join('|');
}

export class AdmiraltyCovertHUD {
    public readonly root: HTMLElement;
    private readonly callbacks: AdmiraltyCovertHUDCallbacks;
    private activeTab: AdmiraltyDomainTab;
    private isCompact = false;
    private visible = false;
    private lastSignature = '';
    private lastSnapshot: AdmiraltyCovertSnapshot | null = null;

    constructor(
        callbacks: AdmiraltyCovertHUDCallbacks = {},
        options: AdmiraltyCovertHUDOptions = {},
    ) {
        this.callbacks = callbacks;
        this.activeTab = options.initialTab ?? 'fleet';
        this.root = h('aside', {
            id: 'admiralty-covert-hud',
            className: 'ach-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Admiralty and Covert Ops Command Strip' },
        });

        const host = options.mountTo !== undefined
            ? options.mountTo
            : (typeof document !== 'undefined' ? document.body : null);
        if (host) {
            host.appendChild(this.root);
        }
    }

    public setVisible(visible: boolean): void {
        if (this.visible === visible) return;
        this.visible = visible;
        this.root.classList.toggle('hidden', !visible);
    }

    public isVisible(): boolean {
        return this.visible;
    }

    public setCompact(compact: boolean): void {
        if (this.isCompact === compact) return;
        this.isCompact = compact;
        this.root.classList.toggle('is-compact', compact);
        this.lastSignature = '';
        if (this.lastSnapshot) {
            this.render(this.lastSnapshot);
        }
    }

    public getActiveTab(): AdmiraltyDomainTab {
        return this.activeTab;
    }

    public setActiveTab(tab: AdmiraltyDomainTab): void {
        if (this.activeTab === tab) return;
        this.activeTab = tab;
        this.lastSignature = '';
        if (this.lastSnapshot) {
            this.render(this.lastSnapshot);
        }
    }

    public update(game: AdmiraltyCovertGameAdapter): AdmiraltyCovertSnapshot {
        const snap = collectAdmiraltyCovertSnapshot(game);
        this.lastSnapshot = snap;
        const sig = buildSignature(snap, this.activeTab, this.isCompact);
        if (sig !== this.lastSignature) {
            this.lastSignature = sig;
            this.render(snap);
        }
        return snap;
    }

    public destroy(): void {
        if (this.root.parentNode) {
            this.root.parentNode.removeChild(this.root);
        }
    }

    private render(snap: AdmiraltyCovertSnapshot): void {
        this.root.classList.toggle('is-compact', this.isCompact);
        this.root.classList.toggle('is-alert', snap.hasUrgentAlert);

        const nodes: HTMLElement[] = [this.buildHeader(snap)];
        if (snap.hasUrgentAlert && snap.urgentAlertLabel) {
            nodes.push(this.buildAlertBar(snap));
        }
        if (!this.isCompact) {
            nodes.push(this.buildDomainTabs(snap));
            if (this.activeTab === 'fleet') {
                nodes.push(this.buildFleetPanel(snap));
            } else if (this.activeTab === 'airdeep') {
                nodes.push(this.buildAirDeepPanel(snap));
            } else {
                nodes.push(this.buildCovertPanel(snap));
            }
        }

        this.root.replaceChildren(...nodes);
        try {
            refreshIcons(this.root);
        } catch {
            // Headless unit test DOM mock without SVG support
        }
    }

    private buildHeader(snap: AdmiraltyCovertSnapshot): HTMLElement {
        const n = snap.naval;
        const airDeepCount =
            snap.aerial.skyCitadelCount +
            snap.aerial.carpetBomberCount +
            snap.subterranean.borerCount +
            snap.subterranean.earthShakerCount;
        const covertCount = snap.covert.infiltratorCount + snap.covert.saboteurCount;

        return h(
            'div',
            { className: 'ach-header' },
            h(
                'div',
                { className: 'ach-title-line' },
                lucideIcon('anchor', 'width: 12px; height: 12px;'),
                h('span', { className: 'ach-title' }, 'Admiralty & Covert'),
            ),
            h(
                'div',
                { className: 'ach-header-right' },
                h(
                    'span',
                    {
                        className: 'ach-summary-line',
                        attrs: { 'data-ach-summary': `${n.totalShips}:${airDeepCount}:${covertCount}` },
                    },
                    `Sea ${n.totalShips} · Air ${airDeepCount} · Ops ${covertCount}`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-collapse-btn',
                        title: this.isCompact ? 'Expand Admiralty Command Strip' : 'Collapse Admiralty Command Strip',
                        attrs: { 'data-ach-action': 'toggle-collapse' },
                        onClick: () => this.setCompact(!this.isCompact),
                    },
                    lucideIcon(this.isCompact ? 'chevron-up' : 'chevron-down', 'width: 12px; height: 12px;'),
                ),
            ),
        );
    }

    private buildAlertBar(snap: AdmiraltyCovertSnapshot): HTMLElement {
        return h(
            'div',
            {
                className: 'ach-alert-row',
                attrs: { 'data-ach-alert': 'active' },
            },
            h(
                'span',
                { className: 'ach-alert-text' },
                lucideIcon('alert-triangle', 'width: 12px; height: 12px;'),
                snap.urgentAlertLabel ?? 'Covert Alert',
            ),
            snap.urgentAlertPos
                ? h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn is-danger',
                        attrs: { 'data-ach-action': 'focus-alert' },
                        onClick: () => {
                            if (!snap.urgentAlertPos) return;
                            if (snap.urgentAlertEntityId !== -1) {
                                this.callbacks.onFocusEntity?.(
                                    snap.urgentAlertEntityId,
                                    snap.urgentAlertPos.x,
                                    snap.urgentAlertPos.y,
                                );
                            } else {
                                this.callbacks.onFocusPosition?.(
                                    snap.urgentAlertPos.x,
                                    snap.urgentAlertPos.y,
                                    0xef4444,
                                );
                            }
                        },
                    },
                    'Locate',
                )
                : null,
        );
    }

    private buildDomainTabs(snap: AdmiraltyCovertSnapshot): HTMLElement {
        const airDeepUnits =
            snap.aerial.skyCitadelCount +
            snap.aerial.carpetBomberCount +
            snap.subterranean.borerCount +
            snap.subterranean.earthShakerCount;
        const covertAgents = snap.covert.infiltratorCount + snap.covert.saboteurCount;

        const tabs: Array<{ id: AdmiraltyDomainTab; label: string }> = [
            { id: 'fleet', label: `Fleet (${snap.naval.totalShips})` },
            { id: 'airdeep', label: `Air & Deep (${airDeepUnits})` },
            { id: 'covert', label: `Covert (${covertAgents})` },
        ];

        return h(
            'div',
            {
                className: 'ach-tabs',
                role: 'tablist',
                attrs: { 'aria-label': 'Multi-domain command wings' },
            },
            ...tabs.map((t) => {
                const active = this.activeTab === t.id;
                return h(
                    'button',
                    {
                        type: 'button',
                        role: 'tab',
                        className: `ach-tab-btn${active ? ' is-active' : ''}`,
                        attrs: {
                            'data-ach-tab': t.id,
                            'aria-selected': active ? 'true' : 'false',
                        },
                        onClick: () => this.setActiveTab(t.id),
                    },
                    t.label,
                );
            }),
        );
    }

    private buildFleetPanel(snap: AdmiraltyCovertSnapshot): HTMLElement {
        const n = snap.naval;
        const flagshipReady = n.primaryFlagshipId !== -1 && n.primaryFlagshipCd <= 0;
        const flagshipBtnLabel = n.flagshipCount === 0
            ? 'No Flagship'
            : flagshipReady
                ? 'Flagship Power'
                : `Flagship ${Math.ceil(n.primaryFlagshipCd)}s`;

        const statusLine = n.totalShips > 0
            ? `Galleons ${n.warGalleonCount} · Bombards ${n.bombardGalleassCount} · Transports ${n.transportCount} (${n.embarkedTroopsCount} troops) · Sails ${n.avgSailIntegrityPct}%`
            : `No active fleet · Docks ${n.dockCount} · Mines ${n.seaMineCount}${n.salvageableWreckCount > 0 ? ` · Wrecks ${n.salvageableWreckCount}` : ''}`;

        const jumpControls: HTMLElement[] = [];
        if (n.primaryFlagshipId !== -1 && n.primaryFlagshipPos) {
            const pos = n.primaryFlagshipPos;
            const id = n.primaryFlagshipId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-flagship' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Flagship',
                ),
            );
        }
        if (n.primaryFleetId !== -1 && n.primaryFleetPos) {
            const pos = n.primaryFleetPos;
            const id = n.primaryFleetId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-fleet' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Fleet',
                ),
            );
        }
        if (n.loadedTransportId !== -1 && n.loadedTransportPos) {
            const pos = n.loadedTransportPos;
            const id = n.loadedTransportId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-transport' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    `Landing (${n.embarkedTroopsCount})`,
                ),
            );
        }
        if (n.salvageableWreckCount > 0 && n.nearestWreckPos) {
            const pos = n.nearestWreckPos;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn is-gold',
                        attrs: { 'data-ach-action': 'focus-wreck' },
                        onClick: () => this.callbacks.onFocusPosition?.(pos.x, pos.y, 0xfbbf24),
                    },
                    `Wreck x${n.salvageableWreckCount}`,
                ),
            );
        }

        return h(
            'div',
            { className: 'ach-panel', attrs: { 'data-ach-panel': 'fleet' } },
            h('div', { className: 'ach-telemetry' }, statusLine),
            jumpControls.length > 0
                ? h('div', { className: 'ach-focus-row' }, ...jumpControls)
                : null,
            h(
                'div',
                { className: 'ach-actions-grid' },
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-action-btn',
                        disabled: n.readyBroadsideCount === 0,
                        title: 'Order all ready War Galleons and Flagships to fire a coordinated broadside salvo',
                        attrs: { 'data-ach-action': 'fleet-broadside' },
                        onClick: () => this.callbacks.onFleetBroadside?.(),
                    },
                    `Broadside (${n.readyBroadsideCount})`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn${n.activeSonarCount > 0 ? ' is-armed' : ''}`,
                        disabled: n.readySonarCount === 0,
                        title: 'Trigger synchronized Sonar Ping across ships to reveal mines and submerged enemies',
                        attrs: { 'data-ach-action': 'fleet-sonar' },
                        onClick: () => this.callbacks.onFleetSonarSweep?.(),
                    },
                    n.activeSonarCount > 0 && n.readySonarCount === 0
                        ? `Sonar Live (${n.activeSonarCount})`
                        : `Sonar Sweep (${n.readySonarCount})`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn is-span-2${flagshipReady ? ' is-accent' : ''}`,
                        disabled: !flagshipReady,
                        title: 'Activate Tier-4 Faction Flagship ultimate power',
                        attrs: { 'data-ach-action': 'flagship-ability' },
                        onClick: () => {
                            if (n.primaryFlagshipId !== -1) {
                                this.callbacks.onCastFlagshipAbility?.(n.primaryFlagshipId);
                            }
                        },
                    },
                    flagshipBtnLabel,
                ),
            ),
        );
    }

    private buildAirDeepPanel(snap: AdmiraltyCovertSnapshot): HTMLElement {
        const a = snap.aerial;
        const s = snap.subterranean;
        const shouldBurrow = s.borerCount > 0 && s.burrowedBorerCount < s.borerCount;

        const airLine = `Sky Citadels ${a.skyCitadelCount} · Bombers ${a.carpetBomberCount}${a.activeBombingRuns > 0 ? ` (${a.activeBombingRuns} live)` : ''} · Flak ${a.flakCannonCount}`;
        const deepLine = `Borers ${s.borerCount} (${s.burrowedBorerCount} burrowed) · Shakers ${s.earthShakerCount} · Tubes ${s.transitTubeCount} (${s.garrisonedTroopsCount} troops)`;

        const jumpControls: HTMLElement[] = [];
        if (a.primaryCitadelId !== -1 && a.primaryCitadelPos) {
            const pos = a.primaryCitadelPos;
            const id = a.primaryCitadelId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-citadel' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Sky Citadel',
                ),
            );
        }
        if (a.primaryBomberId !== -1 && a.primaryBomberPos) {
            const pos = a.primaryBomberPos;
            const id = a.primaryBomberId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-bomber' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Bomber',
                ),
            );
        }
        if (s.primaryBorerId !== -1 && s.primaryBorerPos) {
            const pos = s.primaryBorerPos;
            const id = s.primaryBorerId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-borer' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Borer',
                ),
            );
        }
        if (s.loadedTubeId !== -1 && s.loadedTubePos) {
            const pos = s.loadedTubePos;
            const id = s.loadedTubeId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn is-gold',
                        attrs: { 'data-ach-action': 'focus-tube' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    `Tube (${s.garrisonedTroopsCount})`,
                ),
            );
        }

        return h(
            'div',
            { className: 'ach-panel', attrs: { 'data-ach-panel': 'airdeep' } },
            h('div', { className: 'ach-telemetry' }, airLine),
            h('div', { className: 'ach-telemetry ach-telemetry-sub' }, deepLine),
            jumpControls.length > 0
                ? h('div', { className: 'ach-focus-row' }, ...jumpControls)
                : null,
            h(
                'div',
                { className: 'ach-actions-grid' },
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-action-btn',
                        disabled: a.readyBroadsideCitadels === 0,
                        title: 'Fire Sky Citadel Broadside Volley from all ready airships',
                        attrs: { 'data-ach-action': 'aerial-broadside' },
                        onClick: () => this.callbacks.onAerialBroadside?.(),
                    },
                    `Air Broadside (${a.readyBroadsideCitadels})`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-action-btn',
                        disabled: a.readyParatrooperCitadels === 0,
                        title: 'Deploy Paratrooper squads from ready Sky Citadels',
                        attrs: { 'data-ach-action': 'aerial-paratroop' },
                        onClick: () => this.callbacks.onAerialParatroopDrop?.(),
                    },
                    `Paratroops (${a.readyParatrooperCitadels})`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn${s.burrowedBorerCount > 0 && !shouldBurrow ? ' is-armed' : ''}`,
                        disabled: s.borerCount === 0,
                        title: shouldBurrow
                            ? 'Burrow all Tunnel Borers underground for stealth transit'
                            : 'Surface all burrowed Tunnel Borers for combat',
                        attrs: { 'data-ach-action': 'toggle-borers' },
                        onClick: () => this.callbacks.onSetBorersBurrowed?.(shouldBurrow),
                    },
                    shouldBurrow ? 'Burrow Borers' : 'Surface Borers',
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-action-btn',
                        disabled: s.readyFissureCount === 0,
                        title: 'Trigger Seismic Fissure earthquake on all ready Earth Shakers',
                        attrs: { 'data-ach-action': 'seismic-fissure' },
                        onClick: () => this.callbacks.onTriggerSeismicFissures?.(),
                    },
                    `Fissure (${s.readyFissureCount})`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn is-span-2${s.garrisonedTroopsCount > 0 ? ' is-accent' : ''}`,
                        disabled: s.garrisonedTroopsCount === 0,
                        title: 'Emerge all garrisoned strike squads from your Transit Tube network',
                        attrs: { 'data-ach-action': 'emerge-tubes' },
                        onClick: () => this.callbacks.onEmergeAllTubes?.(),
                    },
                    s.garrisonedTroopsCount > 0
                        ? `Emerge Transit Squads (${s.garrisonedTroopsCount})`
                        : 'Transit Tubes Empty',
                ),
            ),
        );
    }

    private buildCovertPanel(snap: AdmiraltyCovertSnapshot): HTMLElement {
        const c = snap.covert;
        const shouldDisguise = c.infiltratorCount > 0 && c.disguisedCount < c.infiltratorCount;
        const readyCovertOps =
            c.readySiphonCount + c.readyPoisonCount + c.readySatchelCount + c.readySabotageCount;

        const rosterLine = `Guilds ${c.shadowGuildCount} · Spies ${c.infiltratorCount} (${c.disguisedCount} masked) · Saboteurs ${c.saboteurCount}`;
        const opsParts: string[] = [];
        if (c.activeFriendlySatchels > 0) {
            opsParts.push(`Satchels ${c.activeFriendlySatchels} (${Math.max(1, Math.ceil(c.nextFriendlySatchelTimer))}s)`);
        } else {
            opsParts.push('Satchels 0');
        }
        opsParts.push(`Poisoned ${c.activePoisonedBuildings}`);
        opsParts.push(`Tech ${c.researchedCount}/4`);

        const jumpControls: HTMLElement[] = [];
        if (c.primaryInfiltratorId !== -1 && c.primaryInfiltratorPos) {
            const pos = c.primaryInfiltratorPos;
            const id = c.primaryInfiltratorId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-infiltrator' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Infiltrator',
                ),
            );
        }
        if (c.primarySaboteurId !== -1 && c.primarySaboteurPos) {
            const pos = c.primarySaboteurPos;
            const id = c.primarySaboteurId;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-saboteur' },
                        onClick: () => this.callbacks.onFocusEntity?.(id, pos.x, pos.y),
                    },
                    'Saboteur',
                ),
            );
        }
        if (c.primaryGuildPos) {
            const pos = c.primaryGuildPos;
            jumpControls.push(
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'ach-mini-btn',
                        attrs: { 'data-ach-action': 'focus-guild' },
                        onClick: () => this.callbacks.onFocusPosition?.(pos.x, pos.y, 0xa855f7),
                    },
                    'Guild',
                ),
            );
        }

        const techButtons = snap.techs.map((tech) => {
            const costText = formatTechCost(tech.gold, tech.wood, tech.stone);
            return h(
                'button',
                {
                    type: 'button',
                    className: `ach-tech-btn${tech.researched ? ' is-done' : ''}`,
                    disabled: !tech.canResearch,
                    title: tech.researched
                        ? `${tech.label}: Researched (${tech.shortDesc})`
                        : `${tech.label} (${costText}): ${tech.shortDesc}${c.shadowGuildCount === 0 ? ' — Requires Shadow Guild' : ''}`,
                    attrs: { 'data-ach-tech': tech.id },
                    onClick: () => this.callbacks.onResearchEspionageTech?.(tech.id),
                },
                tech.researched ? `${tech.label} · Done` : `${tech.label} ${costText}`,
            );
        });

        return h(
            'div',
            { className: 'ach-panel', attrs: { 'data-ach-panel': 'covert' } },
            h('div', { className: 'ach-telemetry' }, rosterLine),
            h('div', { className: 'ach-telemetry ach-telemetry-sub' }, opsParts.join(' · ')),
            jumpControls.length > 0
                ? h('div', { className: 'ach-focus-row' }, ...jumpControls)
                : null,
            h(
                'div',
                { className: 'ach-actions-grid' },
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn${c.disguisedCount > 0 && !shouldDisguise ? ' is-armed' : ''}`,
                        disabled: c.infiltratorCount === 0,
                        title: shouldDisguise
                            ? 'Mask all Shadow Infiltrators as enemy workers'
                            : 'Drop worker disguise on all Shadow Infiltrators',
                        attrs: { 'data-ach-action': 'toggle-disguise' },
                        onClick: () => this.callbacks.onSetInfiltratorsDisguised?.(shouldDisguise),
                    },
                    shouldDisguise ? 'Mask Spies' : 'Drop Cover',
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: `ach-action-btn${readyCovertOps > 0 ? ' is-accent' : ''}`,
                        disabled: readyCovertOps === 0,
                        title: 'Execute ready Siphon, Poison, Satchel, or Sabotage strikes for agents in range of enemy buildings',
                        attrs: { 'data-ach-action': 'opportunistic-ops' },
                        onClick: () => this.callbacks.onExecuteOpportunisticSpyOps?.(),
                    },
                    `Strike Nearby (${readyCovertOps})`,
                ),
            ),
            h('div', { className: 'ach-tech-grid' }, ...techButtons),
        );
    }
}
