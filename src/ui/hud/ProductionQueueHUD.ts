import {
    ActiveEntities,
    Combat,
    ComponentMask,
    ConstructionProgress,
    Faction,
    Masks,
    Transform,
    UnitType,
} from '../../ecs/Components';
import { PRODUCTION_BUILDING_TYPES } from '../../config/TrainableUnits';
import type { ProductionQueueItem } from '../../economy/productionQueues';
import { UNIT_NAME_PORTRAITS, unitTypeNames } from '../UIConstants';

export interface ActiveProductionEntry {
    buildingId: number;
    buildingName: string;
    unitName: string;
    displayUnitName: string;
    portraitSrc: string;
    progressPct: number;
    remainingSec: number;
    queuedCount: number;
    queuedLabels: string[];
    x: number;
    y: number;
}

export interface IdleProducerBuilding {
    buildingId: number;
    buildingName: string;
    x: number;
    y: number;
}

export interface ProductionQueueHUDCallbacks {
    onFocusBuilding: (buildingId: number, x: number, y: number) => void;
    onCancelSlot: (buildingId: number, slotIndex: number) => void;
}

export interface ProductionQueueSource {
    localPlayerIndex: number;
    productionQueues: Map<number, ProductionQueueItem[]>;
}

const MAX_VISIBLE_PRODUCTION = 6;
const MAX_SLOT_PIPS = 5;

export function formatTrainableUnitLabel(unitName: string): string {
    if (unitName === 'TownHallTier2') return 'Keep (Tier 2)';
    if (unitName === 'TownHallTier3') return 'Citadel (Tier 3)';
    return unitName.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Collects all active local-player production queues across every live building. */
export function collectLocalProductionEntries(source: ProductionQueueSource): ActiveProductionEntry[] {
    const entries: ActiveProductionEntry[] = [];
    const localFac = source.localPlayerIndex;

    for (const [buildingId, queue] of source.productionQueues.entries()) {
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
            portraitSrc: UNIT_NAME_PORTRAITS[front.unitName] || '/assets/fighter.webp',
            progressPct: pct,
            remainingSec: rem,
            queuedCount: queue.length,
            queuedLabels: queue.map((q) => formatTrainableUnitLabel(q.unitName)),
            x: Transform.x[buildingId],
            y: Transform.y[buildingId],
        });
    }

    // Sort by soonest completion first, tie-breaking deterministically by building ID
    entries.sort((a, b) => a.remainingSec - b.remainingSec || a.buildingId - b.buildingId);
    return entries;
}

/** Collects completed local-player production buildings that currently have an empty training queue. */
export function collectIdleProducerBuildings(source: ProductionQueueSource): IdleProducerBuilding[] {
    const idle: IdleProducerBuilding[] = [];
    const localFac = source.localPlayerIndex;
    const count = ActiveEntities.count;
    const dense = ActiveEntities.dense;

    for (let k = 0; k < count; k++) {
        const id = dense[k];
        if ((Masks[id] & ComponentMask.Transform) === 0 || (Masks[id] & ComponentMask.Combat) === 0) continue;
        if (Combat.hp[id] <= 0 || Faction[id] !== localFac) continue;
        if (ConstructionProgress[id] > 0) continue;
        const ut = UnitType[id];
        if (!PRODUCTION_BUILDING_TYPES.includes(ut)) continue;

        const q = source.productionQueues.get(id);
        if (q && q.length > 0) continue;

        idle.push({
            buildingId: id,
            buildingName: unitTypeNames[ut] || 'Building',
            x: Transform.x[id],
            y: Transform.y[id],
        });
    }

    idle.sort((a, b) => a.buildingId - b.buildingId);
    return idle;
}

/**
 * Global Multi-Building Production Queue HUD.
 * Displays live training queues across every friendly production structure simultaneously,
 * with tabular progress bars, multi-slot queue pips, direct × cancel buttons, right-click cancel,
 * click-to-focus camera & select building, and an idle-producer cycle button.
 */
export class ProductionQueueHUD {
    private readonly root: HTMLElement | null;
    private readonly callbacks: ProductionQueueHUDCallbacks;
    private lastSig = '';
    private idleCycleIdx = 0;

    constructor(root: HTMLElement | null, callbacks: ProductionQueueHUDCallbacks) {
        this.root = root;
        this.callbacks = callbacks;
    }

    public hide(): void {
        if (!this.root) return;
        this.root.style.display = 'none';
        if (this.lastSig !== '') {
            this.root.replaceChildren();
            this.lastSig = '';
        }
    }

    public render(
        entries: readonly ActiveProductionEntry[],
        idleProducers: readonly IdleProducerBuilding[] = [],
    ): void {
        if (!this.root) return;
        if (entries.length === 0 && idleProducers.length === 0) {
            this.hide();
            return;
        }

        this.root.style.display = 'flex';
        const visible = entries.slice(0, MAX_VISIBLE_PRODUCTION);
        const overflow = entries.length - visible.length;
        const sig =
            visible.map((e) => `${e.buildingId}:${e.unitName}:${e.progressPct}:${e.queuedCount}`).join('|') +
            `#${overflow}:idle=${idleProducers.length}`;
        if (sig === this.lastSig) return;
        this.lastSig = sig;

        const frag = document.createDocumentFragment();
        const label = document.createElement('span');
        label.className = 'macro-strip-label';
        label.textContent = 'QUEUE';
        frag.appendChild(label);

        for (const entry of visible) {
            const card = document.createElement('div');
            card.className = 'prod-card';
            card.setAttribute('role', 'button');
            card.tabIndex = 0;
            card.dataset.buildingId = String(entry.buildingId);
            card.title = `${entry.displayUnitName} at ${entry.buildingName} (${entry.remainingSec}s left) — Click to focus, Right-click or × to cancel`;
            card.style.position = 'relative';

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
            timeEl.style.fontVariantNumeric = 'tabular-nums';
            timeEl.textContent = `${entry.remainingSec}s`;

            topRow.append(nameEl, timeEl);

            const track = document.createElement('div');
            track.className = 'prod-card-track';
            const fill = document.createElement('div');
            fill.className = 'prod-card-fill';
            fill.style.width = `${entry.progressPct}%`;
            track.appendChild(fill);

            info.append(topRow, track);

            // Multi-slot queue pips (compact rectangular ticks)
            if (entry.queuedCount > 1) {
                const pipsRow = document.createElement('div');
                pipsRow.className = 'prod-card-pips';
                pipsRow.style.display = 'flex';
                pipsRow.style.gap = '2px';
                pipsRow.style.marginTop = '2px';
                const pipCount = Math.min(MAX_SLOT_PIPS, entry.queuedCount);
                for (let p = 0; p < pipCount; p++) {
                    const pip = document.createElement('span');
                    pip.style.display = 'inline-block';
                    pip.style.width = '7px';
                    pip.style.height = '2px';
                    pip.style.background = p === 0 ? '#fbbf24' : 'rgba(148, 163, 184, 0.55)';
                    pipsRow.appendChild(pip);
                }
                info.appendChild(pipsRow);
            }

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.className = 'prod-card-cancel';
            cancelBtn.textContent = '×';
            cancelBtn.title = `Cancel ${entry.displayUnitName} (100% refund)`;
            cancelBtn.setAttribute('aria-label', `Cancel ${entry.displayUnitName}`);
            cancelBtn.style.background = 'rgba(15, 23, 42, 0.72)';
            cancelBtn.style.border = '1px solid rgba(248, 113, 113, 0.45)';
            cancelBtn.style.color = '#fca5a5';
            cancelBtn.style.fontSize = '11px';
            cancelBtn.style.lineHeight = '1';
            cancelBtn.style.padding = '1px 4px';
            cancelBtn.style.cursor = 'pointer';
            cancelBtn.style.marginLeft = '4px';
            cancelBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                this.callbacks.onCancelSlot(entry.buildingId, 0);
            });

            card.append(img, info, cancelBtn);

            if (entry.queuedCount > 1) {
                const badge = document.createElement('span');
                badge.className = 'prod-card-badge';
                badge.style.fontVariantNumeric = 'tabular-nums';
                badge.textContent = `x${entry.queuedCount}`;
                card.appendChild(badge);
            }

            card.addEventListener('click', () => {
                this.callbacks.onFocusBuilding(entry.buildingId, entry.x, entry.y);
            });
            card.addEventListener('contextmenu', (ev) => {
                ev.preventDefault();
                this.callbacks.onCancelSlot(entry.buildingId, 0);
            });

            frag.appendChild(card);
        }

        if (overflow > 0) {
            const more = document.createElement('span');
            more.className = 'prod-overflow-badge';
            more.style.fontVariantNumeric = 'tabular-nums';
            more.textContent = `+${overflow}`;
            more.title = `${overflow} more building queues active`;
            frag.appendChild(more);
        }

        if (idleProducers.length > 0) {
            const idleBtn = document.createElement('button');
            idleBtn.type = 'button';
            idleBtn.className = 'prod-idle-btn';
            idleBtn.style.display = 'inline-flex';
            idleBtn.style.alignItems = 'center';
            idleBtn.style.gap = '4px';
            idleBtn.style.padding = '3px 7px';
            idleBtn.style.background = 'rgba(30, 41, 59, 0.85)';
            idleBtn.style.border = '1px solid rgba(251, 191, 36, 0.45)';
            idleBtn.style.color = '#fde68a';
            idleBtn.style.fontSize = '11px';
            idleBtn.style.fontWeight = '600';
            idleBtn.style.fontVariantNumeric = 'tabular-nums';
            idleBtn.style.whiteSpace = 'nowrap';
            idleBtn.style.cursor = 'pointer';
            idleBtn.textContent = `IDLE ${idleProducers.length}`;
            idleBtn.title = `Cycle ${idleProducers.length} idle production building${idleProducers.length > 1 ? 's' : ''}`;
            idleBtn.addEventListener('click', () => {
                const target = idleProducers[this.idleCycleIdx % idleProducers.length];
                this.idleCycleIdx = (this.idleCycleIdx + 1) % idleProducers.length;
                if (target) {
                    this.callbacks.onFocusBuilding(target.buildingId, target.x, target.y);
                }
            });
            frag.appendChild(idleBtn);
        }

        this.root.replaceChildren(frag);
    }
}
