import type { Game } from '../../Game';

export class SelectionInspectorUI {
    private selectionName: HTMLElement | null;
    private selectionDetails: HTMLElement | null;
    private selectionPortrait: HTMLImageElement | null;
    private selectionTray: HTMLElement | null;

    private unitTypeNames: string[];
    private unitPortraits: Record<number, string>;
    private playClickSound: () => void;

    constructor(
        unitTypeNames: string[],
        unitPortraits: Record<number, string>,
        playClickSound: () => void
    ) {
        this.selectionName = document.getElementById('selection-name');
        this.selectionDetails = document.getElementById('selection-details');
        this.selectionPortrait = document.getElementById('selection-portrait') as HTMLImageElement | null;
        this.selectionTray = document.getElementById('selection-tray');
        this.unitTypeNames = unitTypeNames;
        this.unitPortraits = unitPortraits;
        this.playClickSound = playClickSound;
    }

    public updateEmpty() {
        if (this.selectionPortrait) this.selectionPortrait.style.display = 'none';
        if (this.selectionTray) {
            this.selectionTray.classList.add('hidden');
            this.selectionTray.innerHTML = '';
            this.selectionTray.removeAttribute('data-signature');
        }

        if (this.selectionName && this.selectionName.textContent !== 'Nothing Selected') {
            this.selectionName.textContent = 'Nothing Selected';
        }
        if (this.selectionDetails && this.selectionDetails.textContent !== 'Select units to view actions') {
            this.selectionDetails.textContent = 'Select units to view actions';
        }
    }

    public updateSelection(game: Game, selection: number[]): { primaryType: number; maxCount: number } {
        const typeCount: Record<number, number> = {};
        for (const t of selection) {
            typeCount[t] = (typeCount[t] || 0) + 1;
        }

        let desc = '';
        let primaryType = -1;
        let maxCount = 0;
        for (const [tStr, count] of Object.entries(typeCount)) {
            const t = parseInt(tStr);
            desc += `${count}x ${this.unitTypeNames[t] || `Unit #${t}`} `;
            if (count > maxCount) {
                maxCount = count;
                primaryType = t;
            }
        }

        // Multi-selection Tray
        if (selection.length > 1 && this.selectionTray) {
            if (this.selectionPortrait) this.selectionPortrait.style.display = 'none';
            this.selectionTray.classList.remove('hidden');

            const sig = JSON.stringify(typeCount);
            if (this.selectionTray.getAttribute('data-signature') !== sig) {
                this.selectionTray.setAttribute('data-signature', sig);
                let trayHtml = '';
                for (const [tStr, count] of Object.entries(typeCount)) {
                    const t = parseInt(tStr);
                    const name = this.unitTypeNames[t] || `Unit #${t}`;
                    const portrait = this.unitPortraits[t] || '/assets/fighter.jpg';
                    trayHtml += `<div class="tray-item" data-type="${t}" title="${name} (${count}) - Click to sub-select">
                        <img src="${portrait}" alt="${name}" />
                        <span class="tray-count">${count}</span>
                    </div>`;
                }
                this.selectionTray.innerHTML = trayHtml;
                this.selectionTray.querySelectorAll('.tray-item').forEach(el => {
                    el.addEventListener('click', () => {
                        const t = parseInt(el.getAttribute('data-type')!);
                        this.playClickSound();
                        game.selectOnlyTypeInCurrentSelection(t);
                    });
                });
            }
        } else {
            if (this.selectionTray) {
                this.selectionTray.classList.add('hidden');
                this.selectionTray.removeAttribute('data-signature');
            }
            if (this.selectionPortrait) {
                if (this.unitPortraits[primaryType]) {
                    this.selectionPortrait.src = this.unitPortraits[primaryType];
                    this.selectionPortrait.style.display = 'block';
                } else {
                    this.selectionPortrait.style.display = 'none';
                }
            }
        }

        const newSelectionName = `<i data-lucide="users" style="margin-right: 5px;"></i> ${this.unitTypeNames[primaryType] || `Unit #${primaryType}`} (${maxCount})`;
        if (this.selectionName) {
            if (this.selectionName.innerHTML !== newSelectionName && !this.selectionName.innerHTML.includes('<svg')) {
                this.selectionName.innerHTML = newSelectionName;
            } else if (this.selectionName.getAttribute('data-raw') !== newSelectionName) {
                this.selectionName.setAttribute('data-raw', newSelectionName);
                this.selectionName.innerHTML = newSelectionName;
            }
        }

        if (this.selectionDetails && this.selectionDetails.textContent !== desc) {
            this.selectionDetails.textContent = desc;
        }

        return { primaryType, maxCount };
    }

    public setCustomTitle(html: string) {
        if (this.selectionName && this.selectionName.getAttribute('data-raw') !== html) {
            this.selectionName.setAttribute('data-raw', html);
            this.selectionName.innerHTML = html;
        }
    }
}
