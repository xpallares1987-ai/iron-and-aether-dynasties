import { SKIRMISH_OBJECTIVES } from '../world/SkirmishObjectives';
import type { AITacticalTelemetry } from '../ai/AIDirector';
import type { ObjectiveSiteStatus } from '../ai/AIObjectiveRaider';

export interface ObjectiveIntelCallbacks {
    onJumpToObjective: (siteIndex: number, x: number, y: number) => void;
}

export interface ObjectiveIntelRenderState {
    visible: boolean;
    sites: readonly ObjectiveSiteStatus[];
    telemetry: AITacticalTelemetry;
    playerFactionId?: number;
}

const SHORT_NAMES = ['Shrine', 'Depot', 'Relic'] as const;
const CAPTURE_DURATION_SEC = 15.0;

export function formatObjectiveStatusText(
    site: ObjectiveSiteStatus,
    playerFactionId: number
): { label: string; stateClass: string; ariaState: string } {
    const isCapturing = site.captureProgress > 0.25 && site.capturingFaction >= 0 && site.capturingFaction !== site.controllingFaction;
    const pct = Math.max(1, Math.min(99, Math.round((site.captureProgress / CAPTURE_DURATION_SEC) * 100)));

    if (isCapturing) {
        if (site.capturingFaction === playerFactionId) {
            return {
                label: `Cap ${pct}%`,
                stateClass: 'obj-state-capturing-ally',
                ariaState: `capturing by your forces at ${pct} percent`,
            };
        }
        return {
            label: site.controllingFaction === playerFactionId ? `Raid ${pct}%` : `Enemy ${pct}%`,
            stateClass: 'obj-state-contested',
            ariaState: `contested by enemy raiders at ${pct} percent`,
        };
    }

    if (site.controllingFaction === playerFactionId) {
        return {
            label: 'Yours',
            stateClass: 'obj-state-ally',
            ariaState: 'controlled by your forces',
        };
    }
    if (site.controllingFaction >= 0) {
        return {
            label: 'Enemy',
            stateClass: 'obj-state-enemy',
            ariaState: 'controlled by enemy forces',
        };
    }
    return {
        label: 'Open',
        stateClass: 'obj-state-neutral',
        ariaState: 'neutral and open to capture',
    };
}

export function formatAIIntelSummary(telemetry: AITacticalTelemetry): string {
    const parts: string[] = [
        `${telemetry.difficulty} ${telemetry.personalityName}`,
    ];

    if (telemetry.activeObjectiveRaid?.active) {
        const verb = telemetry.activeObjectiveRaid.isDefense ? 'Defending' : 'Raiding';
        parts.push(`${verb} ${telemetry.activeObjectiveRaid.shortName}`);
    } else if (telemetry.posture !== 'Gathering') {
        parts.push(telemetry.posture);
    }

    if (telemetry.counterFocus !== 'Balanced') {
        parts.push(telemetry.counterFocusLabel);
    } else if (!telemetry.activeObjectiveRaid?.active && telemetry.posture === 'Gathering') {
        parts.push(telemetry.counterFocusLabel);
    }

    if (telemetry.heroRetreating) {
        parts.push('Hero Regrouping');
    }

    return parts.join(' · ');
}

/**
 * Compact top-HUD strip displaying:
 * 1. Clickable Skirmish Objective buttons (Aether Shrine, Supply Depot, War Relic Tower)
 *    that instantly pan the camera to each site and show live ownership / capture %.
 * 2. Clean unboxed Enemy AI Tactical Intel readout (difficulty, personality, counter-play,
 *    objective raid activity, and hero retreat status).
 *
 * Built with 100% safe DOM node APIs (zero `innerHTML`).
 */
export class ObjectiveIntelHUD {
    private readonly container: HTMLElement | null;
    private readonly callbacks: ObjectiveIntelCallbacks;
    private lastSig: string = '';

    constructor(container: HTMLElement | null, callbacks: ObjectiveIntelCallbacks) {
        this.container = container;
        this.callbacks = callbacks;
        if (this.container) {
            this.container.setAttribute('role', 'region');
            this.container.setAttribute('aria-label', 'Skirmish objectives and opponent intel');
        }
    }

    public render(state: ObjectiveIntelRenderState): void {
        if (!this.container) return;

        const hasValidSites = state.sites.some(s => s.x !== 0 || s.y !== 0);
        if (!state.visible || !hasValidSites) {
            this.container.style.display = 'none';
            if (this.lastSig !== '') {
                this.container.replaceChildren();
                this.lastSig = '';
            }
            return;
        }

        const playerFac = state.playerFactionId ?? 0;
        const intelText = formatAIIntelSummary(state.telemetry);

        const siteSig = state.sites
            .map(s => `${s.index}:${s.controllingFaction}:${s.capturingFaction}:${Math.round(s.captureProgress)}`)
            .join(',');
        const sig = `${siteSig}|${intelText}`;
        if (sig === this.lastSig) return;
        this.lastSig = sig;

        this.container.style.display = 'flex';
        const frag = document.createDocumentFragment();

        const objGroup = document.createElement('div');
        objGroup.className = 'obj-intel-sites';

        for (let i = 0; i < state.sites.length; i++) {
            const site = state.sites[i];
            if (site.x === 0 && site.y === 0) continue;

            const def = SKIRMISH_OBJECTIVES[site.index];
            const shortName = SHORT_NAMES[site.index] ?? `Site ${site.index + 1}`;
            const status = formatObjectiveStatusText(site, playerFac);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `obj-site-btn ${status.stateClass}`;
            btn.dataset.siteIndex = String(site.index);
            btn.title = `${def ? `${def.name} (${def.buffLabel})` : shortName} — Click to center camera`;
            btn.setAttribute(
                'aria-label',
                `${def ? def.name : shortName}, ${status.ariaState}. Click to center camera.`
            );

            const nameEl = document.createElement('span');
            nameEl.className = 'obj-site-name';
            nameEl.textContent = shortName;

            const sepEl = document.createElement('span');
            sepEl.className = 'obj-site-sep';
            sepEl.setAttribute('aria-hidden', 'true');
            sepEl.textContent = '·';

            const stateEl = document.createElement('span');
            stateEl.className = 'obj-site-status';
            stateEl.textContent = status.label;

            btn.append(nameEl, sepEl, stateEl);
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.callbacks.onJumpToObjective(site.index, site.x, site.y);
            });
            objGroup.appendChild(btn);
        }

        const divider = document.createElement('span');
        divider.className = 'obj-intel-divider';
        divider.setAttribute('aria-hidden', 'true');

        const intelWrap = document.createElement('div');
        intelWrap.className = 'obj-intel-readout';
        intelWrap.title = `Opponent AI tactical posture: ${intelText}`;

        const intelPrefix = document.createElement('span');
        intelPrefix.className = 'obj-intel-prefix';
        intelPrefix.textContent = 'AI';

        const intelBody = document.createElement('span');
        intelBody.className = 'obj-intel-text';
        intelBody.textContent = intelText;

        intelWrap.append(intelPrefix, intelBody);

        frag.append(objGroup, divider, intelWrap);
        this.container.replaceChildren(frag);
    }

    public destroy(): void {
        if (this.container) {
            this.container.replaceChildren();
            this.container.style.display = 'none';
        }
        this.lastSig = '';
    }
}
