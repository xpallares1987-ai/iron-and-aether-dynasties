import {
    CELESTIAL_EVENT_INFO,
    FAVOR_MIRACLE_COSTS,
    type CelestialSummary,
} from '../../celestial/CelestialManager';
import type { BoonSummary } from '../../relics/BoonManager';
import { h, lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

export interface CelestialBoonGameAdapter {
    localPlayerIndex?: number;
    interactionMode?: string;
    favor?: number;
    aiFavor?: number;
    maxFavor?: number;
    celestialManager?: {
        getCelestialSummary(faction: number): CelestialSummary;
    };
    boonManager?: {
        getBoonSummary(): BoonSummary;
    };
}

export interface CelestialBoonSnapshot {
    localPlayer: number;
    celestial: CelestialSummary;
    boons: BoonSummary;
    isWrathArmed: boolean;
    canCastBlessing: boolean;
    canArmWrath: boolean;
    canInvokeOmen: boolean;
    canInvokeBoonOffering: boolean;
}

export interface CelestialBoonHUDCallbacks {
    onInvokeBlessing?: () => void;
    onToggleWrathTargeting?: () => void;
    onInvokeAstralOmen?: () => void;
    onInvokeBoonOffering?: () => void;
    onOpenBoonDraft?: () => void;
}

export interface CelestialBoonHUDOptions {
    mountTo?: HTMLElement | null;
}

export function formatCountdownClock(seconds: number): string {
    const clamped = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    if (mins <= 0) return `${secs}s`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function collectCelestialBoonSnapshot(
    game: CelestialBoonGameAdapter,
): CelestialBoonSnapshot {
    const localPlayer = game.localPlayerIndex ?? 0;
    const fallbackFavor = Math.floor(localPlayer === 0 ? (game.favor ?? 0) : (game.aiFavor ?? game.favor ?? 0));
    const maxFavor = game.maxFavor ?? 500;

    const celestial: CelestialSummary = game.celestialManager?.getCelestialSummary(localPlayer) ?? {
        dayCount: 1,
        timeOfDay: 30,
        phase: 'Dawn',
        isDay: true,
        season: 'Spring',
        seasonRemaining: 180,
        isRiverFrozen: false,
        currentEvent: 'None',
        eventRemaining: 0,
        activeEventMeta: CELESTIAL_EVENT_INFO.None,
        upcomingEvent: 'BloodMoon',
        upcomingEventMeta: CELESTIAL_EVENT_INFO.BloodMoon,
        nextOmenIn: 110,
        factionPassive: {
            title: 'Sunlight Discipline',
            detail: '+2 HP/s daylight regen active',
            active: true,
        },
        favor: fallbackFavor,
        maxFavor,
        omenCooldown: 0,
        boonOfferingCooldown: 0,
    };

    const boons: BoonSummary = game.boonManager?.getBoonSummary() ?? {
        totalStacks: 0,
        uniqueCount: 0,
        synergyTier: 'None',
        favorRegenPerSec: 0,
        rerollsRemaining: 1,
        isDraftOpen: false,
        activeList: [],
    };

    const isWrathArmed = game.interactionMode === 'InvokeCelestialWrath';
    const favor = celestial.favor;

    return {
        localPlayer,
        celestial,
        boons,
        isWrathArmed,
        canCastBlessing: favor >= FAVOR_MIRACLE_COSTS.blessing,
        canArmWrath: isWrathArmed || favor >= FAVOR_MIRACLE_COSTS.wrath,
        canInvokeOmen:
            celestial.currentEvent === 'None' &&
            celestial.omenCooldown <= 0 &&
            favor >= FAVOR_MIRACLE_COSTS.omen,
        canInvokeBoonOffering:
            boons.isDraftOpen ||
            (celestial.boonOfferingCooldown <= 0 && favor >= FAVOR_MIRACLE_COSTS.boonOffering),
    };
}

function buildSignature(snap: CelestialBoonSnapshot, compact: boolean): string {
    const c = snap.celestial;
    const b = snap.boons;
    const boonKeys = b.activeList.map((item) => `${item.id}:${item.stacks}`).join(',');
    return [
        compact ? '1' : '0',
        c.dayCount,
        c.phase,
        c.season,
        Math.ceil(c.seasonRemaining),
        c.isRiverFrozen ? '1' : '0',
        c.currentEvent,
        Math.ceil(c.eventRemaining),
        c.upcomingEvent,
        Math.ceil(c.nextOmenIn),
        c.factionPassive.title,
        c.factionPassive.active ? '1' : '0',
        c.favor,
        Math.ceil(c.omenCooldown),
        Math.ceil(c.boonOfferingCooldown),
        snap.isWrathArmed ? '1' : '0',
        b.totalStacks,
        b.synergyTier,
        b.isDraftOpen ? '1' : '0',
        boonKeys,
    ].join('|');
}

export class CelestialBoonHUD {
    public readonly root: HTMLElement;
    private readonly callbacks: CelestialBoonHUDCallbacks;
    private isCompact = false;
    private visible = false;
    private lastSignature = '';
    private lastSnapshot: CelestialBoonSnapshot | null = null;

    constructor(callbacks: CelestialBoonHUDCallbacks = {}, options: CelestialBoonHUDOptions = {}) {
        this.callbacks = callbacks;
        this.root = h('aside', {
            id: 'celestial-boon-hud',
            className: 'cbh-root hidden',
            role: 'region',
            attrs: { 'aria-label': 'Celestial and Relic Boon Command Strip' },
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

    public update(game: CelestialBoonGameAdapter): CelestialBoonSnapshot {
        const snap = collectCelestialBoonSnapshot(game);
        this.lastSnapshot = snap;
        const sig = buildSignature(snap, this.isCompact);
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

    private render(snap: CelestialBoonSnapshot): void {
        const c = snap.celestial;
        const hasActiveOmen = c.currentEvent !== 'None';
        this.root.classList.toggle('is-compact', this.isCompact);
        this.root.classList.toggle('is-omen-active', hasActiveOmen);
        this.root.classList.toggle('is-blood-moon', c.currentEvent === 'BloodMoon');
        this.root.classList.toggle('is-lunar', c.currentEvent === 'LunarConjunction');

        const nodes: HTMLElement[] = [this.buildHeader(snap)];
        if (!this.isCompact) {
            nodes.push(this.buildOmenStatus(snap));
            nodes.push(this.buildMiraclesRow(snap));
            nodes.push(this.buildBoonRow(snap));
        }

        this.root.replaceChildren(...nodes);
        refreshIcons(this.root);
    }

    private buildHeader(snap: CelestialBoonSnapshot): HTMLElement {
        const c = snap.celestial;
        const phaseIcon = c.isDay ? 'sun' : 'moon';
        const seasonClock = formatCountdownClock(c.seasonRemaining);

        return h(
            'div',
            { className: 'cbh-header' },
            h(
                'div',
                { className: 'cbh-clock-line' },
                lucideIcon(phaseIcon, 'width: 12px; height: 12px;'),
                h('span', { className: 'cbh-title' }, `Day ${c.dayCount} · ${c.phase}`),
                h('span', { className: 'cbh-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                h(
                    'span',
                    { className: 'cbh-meta', attrs: { 'data-cbh-season': c.season } },
                    `${c.season} ${seasonClock}${c.isRiverFrozen ? ' · Ice' : ''}`,
                ),
            ),
            h(
                'div',
                { className: 'cbh-header-right' },
                h(
                    'span',
                    { className: 'cbh-favor-readout', attrs: { 'data-cbh-favor': String(c.favor) } },
                    `Favor ${c.favor}/${c.maxFavor}`,
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'cbh-collapse-btn',
                        title: this.isCompact ? 'Expand Celestial Command Strip' : 'Collapse Celestial Command Strip',
                        attrs: { 'data-cbh-action': 'toggle-collapse' },
                        onClick: () => this.setCompact(!this.isCompact),
                    },
                    lucideIcon(this.isCompact ? 'chevron-up' : 'chevron-down', 'width: 12px; height: 12px;'),
                ),
            ),
        );
    }

    private buildOmenStatus(snap: CelestialBoonSnapshot): HTMLElement {
        const c = snap.celestial;
        const hasActiveOmen = c.currentEvent !== 'None';
        const omenPrimary = hasActiveOmen
            ? `${c.activeEventMeta.label} · ${formatCountdownClock(c.eventRemaining)}`
            : `Next Omen: ${c.upcomingEventMeta.label} in ${formatCountdownClock(c.nextOmenIn)}`;
        const omenEffect = hasActiveOmen ? c.activeEventMeta.shortEffect : c.upcomingEventMeta.shortEffect;

        return h(
            'div',
            { className: 'cbh-section cbh-omen-section' },
            h(
                'div',
                { className: 'cbh-omen-row' },
                h(
                    'span',
                    {
                        className: `cbh-omen-title ${hasActiveOmen ? 'is-live' : ''}`,
                        attrs: { 'data-cbh-omen': hasActiveOmen ? c.currentEvent : c.upcomingEvent },
                    },
                    omenPrimary,
                ),
                h('span', { className: 'cbh-omen-effect' }, omenEffect),
            ),
            h(
                'div',
                { className: 'cbh-passive-row' },
                h(
                    'span',
                    { className: `cbh-passive-name ${c.factionPassive.active ? 'is-active' : ''}` },
                    c.factionPassive.title,
                ),
                h('span', { className: 'cbh-sep', attrs: { 'aria-hidden': 'true' } }, '·'),
                h('span', { className: 'cbh-passive-detail' }, c.factionPassive.detail),
            ),
        );
    }

    private buildMiraclesRow(snap: CelestialBoonSnapshot): HTMLElement {
        const c = snap.celestial;
        const b = snap.boons;

        const omenLabel = c.currentEvent !== 'None'
            ? 'Omen Live'
            : c.omenCooldown > 0
                ? `Omen ${Math.ceil(c.omenCooldown)}s`
                : `Omen ${FAVOR_MIRACLE_COSTS.omen}`;

        const boonLabel = b.isDraftOpen
            ? 'Open Draft'
            : c.boonOfferingCooldown > 0
                ? `Boon ${Math.ceil(c.boonOfferingCooldown)}s`
                : `Boon ${FAVOR_MIRACLE_COSTS.boonOffering}`;

        return h(
            'div',
            { className: 'cbh-section cbh-miracles-row' },
            h(
                'button',
                {
                    type: 'button',
                    className: 'cbh-miracle-btn',
                    disabled: !snap.canCastBlessing,
                    title: `Divine Blessing (${FAVOR_MIRACLE_COSTS.blessing} Favor): +20% Damage, +5 Armor, +10 HP/s for 30s`,
                    attrs: { 'data-cbh-action': 'invoke-blessing' },
                    onClick: () => this.callbacks.onInvokeBlessing?.(),
                },
                `Blessing ${FAVOR_MIRACLE_COSTS.blessing}`,
            ),
            h(
                'button',
                {
                    type: 'button',
                    className: `cbh-miracle-btn ${snap.isWrathArmed ? 'is-armed' : ''}`,
                    disabled: !snap.canArmWrath,
                    title: `Celestial Wrath (${FAVOR_MIRACLE_COSTS.wrath} Favor): Target ground for 550 AoE orbital beam`,
                    attrs: { 'data-cbh-action': 'toggle-wrath' },
                    onClick: () => this.callbacks.onToggleWrathTargeting?.(),
                },
                snap.isWrathArmed ? 'Cancel Wrath' : `Wrath ${FAVOR_MIRACLE_COSTS.wrath}`,
            ),
            h(
                'button',
                {
                    type: 'button',
                    className: 'cbh-miracle-btn',
                    disabled: !snap.canInvokeOmen,
                    title: `Summon ${c.upcomingEventMeta.label} immediately (${FAVOR_MIRACLE_COSTS.omen} Favor, 45s CD)`,
                    attrs: { 'data-cbh-action': 'invoke-omen' },
                    onClick: () => this.callbacks.onInvokeAstralOmen?.(),
                },
                omenLabel,
            ),
            h(
                'button',
                {
                    type: 'button',
                    className: `cbh-miracle-btn ${b.isDraftOpen ? 'is-armed' : ''}`,
                    disabled: !snap.canInvokeBoonOffering,
                    title: b.isDraftOpen
                        ? 'Resume open Relic Boon draft'
                        : `Conjure a Relic Boon Draft (${FAVOR_MIRACLE_COSTS.boonOffering} Favor, 60s CD)`,
                    attrs: { 'data-cbh-action': 'invoke-boon' },
                    onClick: () => {
                        if (b.isDraftOpen) {
                            this.callbacks.onOpenBoonDraft?.();
                        } else {
                            this.callbacks.onInvokeBoonOffering?.();
                        }
                    },
                },
                boonLabel,
            ),
        );
    }

    private buildBoonRow(snap: CelestialBoonSnapshot): HTMLElement {
        const b = snap.boons;
        const synergyLine = b.totalStacks > 0
            ? `Boons: ${b.totalStacks} · ${b.synergyTier} · +${b.favorRegenPerSec.toFixed(1)} Favor/s`
            : 'No Relic Boons claimed · Spend Favor or repel waves to draft';

        const listPreview = b.activeList.slice(0, 3).map((entry) =>
            h(
                'span',
                {
                    className: `cbh-boon-entry is-${entry.rarity}`,
                    title: `${entry.name} (Rank ${entry.stacks}): ${entry.description}`,
                },
                `${entry.name}${entry.stacks > 1 ? ` x${entry.stacks}` : ''}`,
            ),
        );

        return h(
            'div',
            { className: 'cbh-section cbh-boon-section' },
            h('div', { className: 'cbh-boon-summary', attrs: { 'data-cbh-synergy': b.synergyTier } }, synergyLine),
            listPreview.length > 0
                ? h(
                    'div',
                    { className: 'cbh-boon-list' },
                    ...listPreview,
                    b.activeList.length > 3
                        ? h('span', { className: 'cbh-boon-more' }, `+${b.activeList.length - 3} more`)
                        : null,
                )
                : null,
        );
    }
}
