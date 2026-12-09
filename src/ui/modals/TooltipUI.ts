import type { CommandDef } from '../../core/Types';

export class TooltipUI {
    private tooltip: HTMLDivElement | null;
    private tooltipTitle: HTMLHeadingElement | null;
    private tooltipDesc: HTMLParagraphElement | null;
    private tooltipCost: HTMLDivElement | null;
    private refreshIconsFn?: (el?: HTMLElement) => void;

    constructor(refreshIcons?: (el?: HTMLElement) => void) {
        this.tooltip = document.getElementById('tooltip') as HTMLDivElement | null;
        this.tooltipTitle = document.getElementById('tooltip-title') as HTMLHeadingElement | null;
        this.tooltipDesc = document.getElementById('tooltip-desc') as HTMLParagraphElement | null;
        this.tooltipCost = document.getElementById('tooltip-cost') as HTMLDivElement | null;
        this.refreshIconsFn = refreshIcons;
    }

    public show(cmd: CommandDef) {
        if (!this.tooltip || !this.tooltipTitle || !this.tooltipDesc || !cmd.tooltip) return;

        this.tooltip.classList.add('visible');
        this.tooltipTitle.innerText = cmd.tooltip.title;

        let desc = cmd.tooltip.desc;
        if (cmd.isAutoCast) {
            desc += `\n[Right-Click: Toggle Auto-Cast (${cmd.autoCastActive ? 'ACTIVE' : 'INACTIVE'})]`;
        }
        this.tooltipDesc.innerText = desc;

        if (this.tooltipCost) {
            this.tooltipCost.innerHTML = '';
            if (cmd.tooltip.cost) {
                const c = cmd.tooltip.cost;
                if (c.gold) this.tooltipCost.innerHTML += `<div class="cost-item cost-gold"><i data-lucide="coins"></i>${c.gold}</div>`;
                if (c.wood) this.tooltipCost.innerHTML += `<div class="cost-item cost-wood"><i data-lucide="trees"></i>${c.wood}</div>`;
                if (c.stone) this.tooltipCost.innerHTML += `<div class="cost-item cost-stone"><i data-lucide="mountain"></i>${c.stone}</div>`;
                if (c.food) this.tooltipCost.innerHTML += `<div class="cost-item cost-food" style="color:#f97316;"><i data-lucide="wheat"></i>${c.food}</div>`;
                if (c.favor) this.tooltipCost.innerHTML += `<div class="cost-item cost-favor" style="color:#a855f7;"><i data-lucide="sparkles"></i>${c.favor}</div>`;
            }
            if (this.refreshIconsFn) {
                this.refreshIconsFn(this.tooltipCost);
            }
        }
    }

    public hide() {
        if (this.tooltip) {
            this.tooltip.classList.remove('visible');
        }
    }
}
