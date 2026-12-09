import { Masks, ComponentMask, Selected, Faction, UnitType, MAX_ENTITIES } from '../../ecs/Components';
import type { Game } from '../../Game';

export class ProductionQueueUI {
    private container: HTMLElement | null;
    private progressBar: HTMLElement | null;
    private timer: HTMLElement | null;
    private slots: HTMLElement | null;
    private unitPortraits: Record<string, string>;

    private static readonly PROD_BUILDINGS = [5, 7, 10, 29, 46, 51, 52, 68, 69, 70, 71, 72, 73, 74, 148];

    constructor(unitPortraits: Record<string, string>) {
        this.container = document.getElementById('production-queue-container');
        this.progressBar = document.getElementById('pq-progress-bar');
        this.timer = document.getElementById('pq-timer');
        this.slots = document.getElementById('pq-slots');
        this.unitPortraits = unitPortraits;
    }

    public update(game: Game) {
        if (!this.container || !this.progressBar || !this.timer || !this.slots) return;

        let selectedPlayerBuildingId = -1;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Selected) !== 0 && Selected[i] === 1 && Faction[i] === 0) {
                const u = UnitType[i];
                if (ProductionQueueUI.PROD_BUILDINGS.includes(u)) {
                    selectedPlayerBuildingId = i;
                    break;
                }
            }
        }

        if (selectedPlayerBuildingId !== -1) {
            const queue = game.getBuildingQueue(selectedPlayerBuildingId);
            if (queue.length > 0) {
                this.container.classList.remove('hidden');
                const cur = queue[0];
                const pct = Math.min(100, (cur.progress / cur.trainTime) * 100);
                this.progressBar.style.width = `${pct}%`;
                this.timer.textContent = `${Math.max(0, cur.trainTime - cur.progress).toFixed(1)}s`;

                const queueSig = `${queue.length}-${queue.map(q => q.id).join(',')}`;
                if (this.slots.getAttribute('data-qsig') !== queueSig) {
                    this.slots.setAttribute('data-qsig', queueSig);
                    let slotsHtml = '';
                    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
                        const item = queue[qIdx];
                        const icon = this.unitPortraits[item.unitName] || '/assets/fighter.jpg';
                        slotsHtml += `<div class="pq-slot" data-qidx="${qIdx}" title="${item.unitName} (Click to Cancel & Refund)">
                            <img src="${icon}" alt="${item.unitName}" />
                        </div>`;
                    }
                    this.slots.innerHTML = slotsHtml;
                    this.slots.querySelectorAll('.pq-slot').forEach(slotEl => {
                        slotEl.addEventListener('click', () => {
                            const qIdx = parseInt(slotEl.getAttribute('data-qidx')!);
                            game.audio.playUIClick();
                            game.cancelQueueItem(selectedPlayerBuildingId, qIdx);
                        });
                    });
                }
            } else {
                this.container.classList.add('hidden');
                this.slots.removeAttribute('data-qsig');
            }
        } else {
            this.container.classList.add('hidden');
            this.slots.removeAttribute('data-qsig');
        }
    }
}
