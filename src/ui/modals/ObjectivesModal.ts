import type { Game } from '../../Game';

export class ObjectivesModal {
    private modal: HTMLElement | null;
    private title: HTMLElement | null;
    private subtitle: HTMLElement | null;
    private list: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private refreshIconsFn?: (el?: HTMLElement) => void;

    constructor(refreshIcons?: (el?: HTMLElement) => void) {
        this.modal = document.getElementById('objectives-modal');
        this.title = document.getElementById('objmodal-title');
        this.subtitle = document.getElementById('objmodal-subtitle');
        this.list = document.getElementById('objmodal-list');
        this.closeBtn = document.getElementById('objmodal-close-btn');
        this.refreshIconsFn = refreshIcons;

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.hide());
        }
    }

    public open(game: Game) {
        if (!this.modal || !game.currentScenario) return;
        const s = game.currentScenario;

        if (this.title) this.title.textContent = s.name;
        if (this.subtitle) this.subtitle.textContent = `${s.subtitle} (Chapter ${s.chapterNumber})`;

        if (this.list) {
            this.list.innerHTML = '';
            for (const obj of s.objectives) {
                const row = document.createElement('div');
                const isCompleted = (obj as any).isCompleted;
                row.className = `obj-item ${isCompleted ? 'completed' : ''} ${obj.isOptional ? 'optional' : ''}`;
                const icon = isCompleted ? 'sparkles' : 'target';
                const label =
                    (obj.isOptional ? '[Optional] ' : '[Primary] ') +
                    (obj.description ||
                        (obj.type === 'DestroyEnemy'
                            ? 'Destroy the Enemy Base'
                            : obj.type === 'Survive'
                            ? `Hold out for ${obj.targetTime! / 60} minutes`
                            : obj.type === 'Gather'
                            ? `Harvest ${obj.targetAmount} ${obj.targetResource}`
                            : 'Escort the King to Safety'));
                row.innerHTML = `<i data-lucide="${icon}"></i> <span>${label}</span>`;
                this.list.appendChild(row);
            }
        }

        this.modal.classList.remove('hidden');
        if (this.refreshIconsFn) {
            this.refreshIconsFn(this.modal);
        }
    }

    public hide() {
        if (this.modal) {
            this.modal.classList.add('hidden');
        }
    }

    public toggle(game: Game) {
        if (this.modal && !this.modal.classList.contains('hidden')) {
            this.hide();
        } else {
            this.open(game);
        }
    }
}
