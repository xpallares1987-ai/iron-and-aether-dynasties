import type { Game } from '../Game';
import {
    ActiveEntities,
    ComponentMask,
    Masks,
    Selected,
} from '../ecs/Components';
import type { WorkerRole } from '../managers/ControlGroupHandler';
import { BattlefieldAlertFeedUI } from './BattlefieldAlertFeedUI';
import { ObjectiveIntelHUD } from './ObjectiveIntelHUD';
import { readSkirmishObjectiveSites } from '../ai/AIObjectiveRaider';
import {
    ProductionQueueHUD,
    collectIdleProducerBuildings,
    collectLocalProductionEntries,
    formatTrainableUnitLabel,
    type ActiveProductionEntry,
    type IdleProducerBuilding,
} from './hud/ProductionQueueHUD';

export {
    ProductionQueueHUD,
    collectIdleProducerBuildings,
    collectLocalProductionEntries,
    formatTrainableUnitLabel,
    type ActiveProductionEntry,
    type IdleProducerBuilding,
};

const WORKER_ROLE_META: readonly { role: WorkerRole; label: string; short: string; title: string }[] = [
    { role: 'gold', label: 'Gold', short: 'G', title: 'Workers mining Gold — click to cycle (Shift+Click to add)' },
    { role: 'wood', label: 'Wood', short: 'W', title: 'Workers harvesting Wood — click to cycle (Shift+Click to add)' },
    { role: 'stone', label: 'Stone', short: 'S', title: 'Workers quarrying Stone — click to cycle (Shift+Click to add)' },
    { role: 'build', label: 'Build', short: 'B', title: 'Workers building or repairing — click to cycle (Shift+Click to add)' },
    { role: 'idle', label: 'Idle', short: 'I', title: 'Idle workers — click to cycle (Shift+Click to add)' },
];

export class MacroHUD {
    private readonly game: Game;
    private readonly workerSplitEl: HTMLElement | null;
    private readonly prodBarEl: HTMLElement | null;
    private readonly alertFeedEl: HTMLElement | null;
    private readonly objectiveIntelEl: HTMLElement | null;
    public readonly alertFeedUI: BattlefieldAlertFeedUI;
    public readonly objectiveIntelHUD: ObjectiveIntelHUD;
    public readonly productionQueueHUD: ProductionQueueHUD;

    private lastWorkerSig = '';
    private workerButtons: Map<WorkerRole, { btn: HTMLButtonElement; countEl: HTMLElement }> = new Map();

    constructor(
        game: Game,
        els?: {
            workerSplitEl?: HTMLElement | null;
            prodBarEl?: HTMLElement | null;
            alertFeedEl?: HTMLElement | null;
            objectiveIntelEl?: HTMLElement | null;
        },
    ) {
        this.game = game;
        this.workerSplitEl = els?.workerSplitEl !== undefined ? els.workerSplitEl : document.getElementById('worker-split-strip');
        this.prodBarEl = els?.prodBarEl !== undefined ? els.prodBarEl : document.getElementById('global-production-strip');
        this.alertFeedEl = els?.alertFeedEl !== undefined ? els.alertFeedEl : document.getElementById('battlefield-alert-feed');
        this.objectiveIntelEl = els?.objectiveIntelEl !== undefined ? els.objectiveIntelEl : document.getElementById('objective-intel-hud');
        this.productionQueueHUD = new ProductionQueueHUD(this.prodBarEl, {
            onFocusBuilding: (buildingId, x, y) => {
                this.selectAndFocusBuilding(buildingId, x, y);
            },
            onCancelSlot: (buildingId, slotIndex) => {
                this.game.issueOrder({ type: 'CANCEL_TRAIN', targetEntityId: buildingId, slotIndex });
            },
        });
        this.alertFeedUI = new BattlefieldAlertFeedUI(this.alertFeedEl, {
            onJumpToAlert: (alert) => {
                this.game.focusAlertLocation(alert.x, alert.y, alert.category);
            },
            onJumpLatest: () => {
                this.game.jumpToLatestAlert();
            },
            onDismissAlert: (alertId) => {
                this.game.alerts.dismiss(alertId);
                this.updateAlertFeed();
            },
            onClearAll: () => {
                this.game.alerts.clear();
                this.updateAlertFeed();
            },
        });
        this.objectiveIntelHUD = new ObjectiveIntelHUD(this.objectiveIntelEl, {
            onJumpToObjective: (_siteIndex, x, y) => {
                this.game.focusAlertLocation(x, y, 'objective');
            },
        });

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

        const rebalanceBtn = document.createElement('button');
        rebalanceBtn.type = 'button';
        rebalanceBtn.className = 'worker-split-btn worker-rebalance-btn';
        rebalanceBtn.title = 'Auto-balance idle and oversaturated workers across active mines, groves, and quarries';
        rebalanceBtn.textContent = 'Balance';
        rebalanceBtn.addEventListener('click', () => {
            const moved = this.game.autoBalanceWorkers();
            if (moved > 0) {
                this.game.audio.playUIClick();
            }
        });
        this.workerSplitEl.appendChild(rebalanceBtn);
    }

    public update(): void {
        if (!this.game.isPlaying || this.game.isAIVsAI) {
            if (this.workerSplitEl) this.workerSplitEl.style.display = 'none';
            this.productionQueueHUD.hide();
            this.alertFeedUI.render({
                alerts: [],
                version: this.game.alerts.getVersion(),
                gameTimeSec: this.game.gameTime,
                hotkeyLabel: this.game.keybinds.getLabel('jumpToAlert'),
                visible: false,
            });
            this.objectiveIntelHUD.render({
                visible: false,
                sites: [],
                telemetry: this.game.aiDirector.getTacticalTelemetry(),
                playerFactionId: this.game.localPlayerIndex,
            });
            return;
        }

        this.updateWorkerSplit();
        this.updateGlobalProduction();
        this.updateAlertFeed();
        this.updateObjectiveIntel();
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
        const idleProducers = collectIdleProducerBuildings(this.game);
        this.productionQueueHUD.render(entries, idleProducers);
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
        this.alertFeedUI.render({
            alerts: active,
            version: this.game.alerts.getVersion(),
            gameTimeSec: this.game.gameTime,
            hotkeyLabel: this.game.keybinds.getLabel('jumpToAlert'),
            visible: true,
        });
    }

    private updateObjectiveIntel(): void {
        if (!this.objectiveIntelEl || !this.game.aiDirector) return;
        this.objectiveIntelHUD.render({
            visible: true,
            sites: readSkirmishObjectiveSites(),
            telemetry: this.game.aiDirector.getTacticalTelemetry(),
            playerFactionId: this.game.localPlayerIndex,
        });
    }
}
