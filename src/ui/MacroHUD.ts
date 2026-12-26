import type { Game } from '../Game';
import {
    ActiveEntities,
    ComponentMask,
    ConstructionProgress,
    Faction,
    Masks,
    Selected,
    Transform,
    UnitType,
} from '../ecs/Components';
import { formatAlertTimestamp, type BattlefieldAlert } from '../core/BattlefieldAlerts';
import type { WorkerRole } from '../managers/ControlGroupHandler';
import { UNIT_NAME_PORTRAITS, unitTypeNames } from './UIConstants';

export interface ActiveProductionEntry {
    buildingId: number;
    buildingName: string;
    unitName: string;
    displayUnitName: string;
    portraitSrc: string;
    progressPct: number;
    remainingSec: number;
    queuedCount: number;
    x: number;
    y: number;
}

const MAX_VISIBLE_PRODUCTION = 6;

const WORKER_ROLE_META: readonly { role: WorkerRole; label: string; short: string; title: string }[] = [
    { role: 'gold', label: 'Gold', short: 'G', title: 'Workers mining Gold — click to cycle (Shift+Click to add)' },
    { role: 'wood', label: 'Wood', short: 'W', title: 'Workers harvesting Wood — click to cycle (Shift+Click to add)' },
    { role: 'stone', label: 'Stone', short: 'S', title: 'Workers quarrying Stone — click to cycle (Shift+Click to add)' },
    { role: 'build', label: 'Build', short: 'B', title: 'Workers building or repairing — click to cycle (Shift+Click to add)' },
    { role: 'idle', label: 'Idle', short: 'I', title: 'Idle workers — click to cycle (Shift+Click to add)' },
];

export function formatTrainableUnitLabel(unitName: string): string {
    if (unitName === 'TownHallTier2') return 'Keep (Tier 2)';
    if (unitName === 'TownHallTier3') return 'Citadel (Tier 3)';
    return unitName.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Collects all active local-player production queues across every live building. */
export function collectLocalProductionEntries(game: Game): ActiveProductionEntry[] {
    const entries: ActiveProductionEntry[] = [];
    const localFac = game.localPlayerIndex;

    for (const [buildingId, queue] of game.productionQueues.entries()) {
        if (!queue || queue.length === 0) continue;
        if (Masks[buildingId] === 0) continue;
        if (Faction[buildingId] !== localFac) continue;
        if (ConstructionProgress[buildingId] > 0) continue;

        const front = queue[0];
        const trainTime = Math.max(0.1, front.trainTime);
        const pct = Math.max(0, Math.min(100, Math.round((front.progress / trainTime) * 100)));
        const rem = Math.max(0, Math.ceil(trainTime - front.progress));
        const bName = unitTypeNames[UnitType[buildingId]] || 'Building';

        entries.push({
            buildingId,
            buildingName: bName,
            unitName: front.unitName,
            displayUnitName: formatTrainableUnitLabel(front.unitName),
            portraitSrc: UNIT_NAME_PORTRAITS[front.unitName] || '/assets/fighter.jpg',
            progressPct: pct,
            remainingSec: rem,
            queuedCount: queue.length,
            x: Transform.x[buildingId],
            y: Transform.y[buildingId],
        });
    }

    // Sort by soonest completion first, tie-breaking deterministically by building ID
    entries.sort((a, b) => a.remainingSec - b.remainingSec || a.buildingId - b.buildingId);
    return entries;
}

export class MacroHUD {
    private readonly game: Game;
    private readonly workerSplitEl: HTMLElement | null;
    private readonly prodBarEl: HTMLElement | null;
    private readonly alertFeedEl: HTMLElement | null;

    private lastWorkerSig = '';
    private lastProdSig = '';
    private lastAlertSig = '';
    private workerButtons: Map<WorkerRole, { btn: HTMLButtonElement; countEl: HTMLElement }> = new Map();

    constructor(
        game: Game,
        els?: {
            workerSplitEl?: HTMLElement | null;
            prodBarEl?: HTMLElement | null;
            alertFeedEl?: HTMLElement | null;
        },
    ) {
        this.game = game;
        this.workerSplitEl = els?.workerSplitEl !== undefined ? els.workerSplitEl : document.getElementById('worker-split-strip');
        this.prodBarEl = els?.prodBarEl !== undefined ? els.prodBarEl : document.getElementById('global-production-strip');
        this.alertFeedEl = els?.alertFeedEl !== undefined ? els.alertFeedEl : document.getElementById('battlefield-alert-feed');

        this.initWorkerSplitButtons();
    }

    private initWorkerSplitButtons(): void {
        if (!this.workerSplitEl) return;
        this.workerSplitEl.replaceChildren();
        this.workerButtons.clear();

        const heading = document.createElement('span');
        heading.className = 'macro-strip-label';
        heading.textContent = 'WORKERS';
        this.workerSplitEl.appendChild(heading);

        for (const meta of WORKER_ROLE_META) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `worker-split-btn worker-role-${meta.role}`;
            btn.dataset.role = meta.role;
            btn.title = meta.title;

            const dot = document.createElement('span');
            dot.className = 'worker-role-dot';
            dot.setAttribute('aria-hidden', 'true');

            const nameSpan = document.createElement('span');
            nameSpan.className = 'worker-role-name';
            nameSpan.textContent = meta.label;

            const countEl = document.createElement('span');
            countEl.className = 'worker-role-count';
            countEl.textContent = '0';

            btn.append(dot, nameSpan, countEl);
            btn.addEventListener('click', (ev) => {
                this.game.inputManager.cycleWorkerRole(meta.role, ev.shiftKey);
            });

            this.workerSplitEl.appendChild(btn);
            this.workerButtons.set(meta.role, { btn, countEl });
        }
    }

    public update(): void {
        if (!this.game.isPlaying || this.game.isAIVsAI) {
            if (this.workerSplitEl) this.workerSplitEl.style.display = 'none';
            if (this.prodBarEl) this.prodBarEl.style.display = 'none';
            if (this.alertFeedEl) this.alertFeedEl.style.display = 'none';
            return;
        }

        this.updateWorkerSplit();
        this.updateGlobalProduction();
        this.updateAlertFeed();
    }

    private updateWorkerSplit(): void {
        if (!this.workerSplitEl) return;
        const buckets = this.game.inputManager.getWorkerRoleBuckets();
        const total =
            buckets.gold.length +
            buckets.wood.length +
            buckets.stone.length +
            buckets.build.length +
            buckets.idle.length;

        if (total === 0) {
            this.workerSplitEl.style.display = 'none';
            this.lastWorkerSig = '';
            return;
        }

        this.workerSplitEl.style.display = 'flex';
        const sig = `${buckets.gold.length}|${buckets.wood.length}|${buckets.stone.length}|${buckets.build.length}|${buckets.idle.length}`;
        if (sig === this.lastWorkerSig) return;
        this.lastWorkerSig = sig;

        for (const meta of WORKER_ROLE_META) {
            const pair = this.workerButtons.get(meta.role);
            if (!pair) continue;
            const n = buckets[meta.role].length;
            pair.countEl.textContent = String(n);
            pair.btn.classList.toggle('is-empty', n === 0);
            pair.btn.classList.toggle('is-alert', meta.role === 'idle' && n > 0);
        }
    }

    private updateGlobalProduction(): void {
        if (!this.prodBarEl) return;
        const entries = collectLocalProductionEntries(this.game);
        if (entries.length === 0) {
            this.prodBarEl.style.display = 'none';
            if (this.lastProdSig !== '') {
                this.prodBarEl.replaceChildren();
                this.lastProdSig = '';
            }
            return;
        }

        this.prodBarEl.style.display = 'flex';
        const visible = entries.slice(0, MAX_VISIBLE_PRODUCTION);
        const overflow = entries.length - visible.length;
        const sig =
            visible.map(e => `${e.buildingId}:${e.unitName}:${e.progressPct}:${e.queuedCount}`).join('|') +
            `#${overflow}`;
        if (sig === this.lastProdSig) return;
        this.lastProdSig = sig;

        const frag = document.createDocumentFragment();
        const label = document.createElement('span');
        label.className = 'macro-strip-label';
        label.textContent = 'QUEUE';
        frag.appendChild(label);

        for (const entry of visible) {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'prod-card';
            card.title = `${entry.displayUnitName} at ${entry.buildingName} (${entry.remainingSec}s left) — Click to focus, Right-click to cancel`;

            const img = document.createElement('img');
            img.className = 'prod-card-portrait';
            img.src = entry.portraitSrc;
            img.alt = entry.displayUnitName;

            const info = document.createElement('div');
            info.className = 'prod-card-info';

            const topRow = document.createElement('div');
            topRow.className = 'prod-card-top';

            const nameEl = document.createElement('span');
            nameEl.className = 'prod-card-name';
            nameEl.textContent = entry.displayUnitName;

            const timeEl = document.createElement('span');
            timeEl.className = 'prod-card-time';
            timeEl.textContent = `${entry.remainingSec}s`;

            topRow.append(nameEl, timeEl);

            const track = document.createElement('div');
            track.className = 'prod-card-track';
            const fill = document.createElement('div');
            fill.className = 'prod-card-fill';
            fill.style.width = `${entry.progressPct}%`;
            track.appendChild(fill);

            info.append(topRow, track);
            card.append(img, info);

            if (entry.queuedCount > 1) {
                const badge = document.createElement('span');
                badge.className = 'prod-card-badge';
                badge.textContent = `x${entry.queuedCount}`;
                card.appendChild(badge);
            }

            card.addEventListener('click', () => {
                this.selectAndFocusBuilding(entry.buildingId, entry.x, entry.y);
            });
            card.addEventListener('contextmenu', (ev) => {
                ev.preventDefault();
                this.game.issueOrder({ type: 'CANCEL_TRAIN', targetEntityId: entry.buildingId, slotIndex: 0 });
            });

            frag.appendChild(card);
        }

        if (overflow > 0) {
            const more = document.createElement('span');
            more.className = 'prod-overflow-badge';
            more.textContent = `+${overflow}`;
            more.title = `${overflow} more building queues active`;
            frag.appendChild(more);
        }

        this.prodBarEl.replaceChildren(frag);
    }

    private selectAndFocusBuilding(buildingId: number, x: number, y: number): void {
        if (Masks[buildingId] === 0) return;
        const dense = ActiveEntities.dense;
        const count = ActiveEntities.count;
        for (let idx = 0; idx < count; idx++) {
            const id = dense[idx];
            if ((Masks[id] & ComponentMask.Selected) !== 0) {
                Selected[id] = 0;
            }
        }
        Selected[buildingId] = 1;
        this.game.panCameraToWorld(x, y);
    }

    private updateAlertFeed(): void {
        if (!this.alertFeedEl) return;
        const active = this.game.alerts.getActive(this.game.gameTime);
        if (active.length === 0) {
            this.alertFeedEl.style.display = 'none';
            if (this.lastAlertSig !== '') {
                this.alertFeedEl.replaceChildren();
                this.lastAlertSig = '';
            }
            return;
        }

        this.alertFeedEl.style.display = 'flex';
        const hotkeyLabel = this.game.keybinds.getLabel('jumpToAlert');
        const sig = `${this.game.alerts.getVersion()}|${hotkeyLabel}|${active.length}`;
        if (sig === this.lastAlertSig) return;
        this.lastAlertSig = sig;

        const frag = document.createDocumentFragment();
        for (let i = 0; i < active.length; i++) {
            frag.appendChild(this.createAlertRow(active[i], i === 0 ? hotkeyLabel : null));
        }
        this.alertFeedEl.replaceChildren(frag);
    }

    private createAlertRow(alert: BattlefieldAlert, hotkeyBadge: string | null): HTMLElement {
        const row = document.createElement('div');
        row.className = `bf-alert-item bf-alert-${alert.category}`;
        row.dataset.alertId = String(alert.id);

        const bodyBtn = document.createElement('button');
        bodyBtn.type = 'button';
        bodyBtn.className = 'bf-alert-btn';
        bodyBtn.title = `Jump camera to ${alert.title}`;

        const accent = document.createElement('span');
        accent.className = 'bf-alert-accent';
        accent.setAttribute('aria-hidden', 'true');

        const textWrap = document.createElement('div');
        textWrap.className = 'bf-alert-text';

        const top = document.createElement('div');
        top.className = 'bf-alert-top';

        const title = document.createElement('span');
        title.className = 'bf-alert-title';
        title.textContent = alert.title;

        const time = document.createElement('span');
        time.className = 'bf-alert-time';
        time.textContent = formatAlertTimestamp(alert.createdAtSec);

        top.append(title, time);
        textWrap.appendChild(top);

        if (alert.detail || hotkeyBadge) {
            const sub = document.createElement('div');
            sub.className = 'bf-alert-sub';
            const detailSpan = document.createElement('span');
            detailSpan.className = 'bf-alert-detail';
            detailSpan.textContent = alert.detail;
            sub.appendChild(detailSpan);

            if (hotkeyBadge) {
                const kbd = document.createElement('span');
                kbd.className = 'bf-alert-kbd';
                kbd.textContent = hotkeyBadge;
                sub.appendChild(kbd);
            }
            textWrap.appendChild(sub);
        }

        bodyBtn.append(accent, textWrap);
        bodyBtn.addEventListener('click', () => {
            this.game.focusAlertLocation(alert.x, alert.y);
        });

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'bf-alert-dismiss';
        closeBtn.textContent = '×';
        closeBtn.title = 'Dismiss alert';
        closeBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            this.game.alerts.dismiss(alert.id);
            this.updateAlertFeed();
        });

        row.append(bodyBtn, closeBtn);
        return row;
    }
}
