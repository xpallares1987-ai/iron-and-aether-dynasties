import { PowerGridState } from '../../ecs/Components';

export class PowerGridHUD {
    private container: HTMLElement | null;
    private powerBarFill: HTMLElement | null;
    private powerText: HTMLElement | null;
    private batteryIndicator: HTMLElement | null;
    private statusBadge: HTMLElement | null;

    constructor() {
        this.container = document.getElementById('power-grid-hud');
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.id = 'power-grid-hud';
            this.container.className = 'flex items-center gap-2 px-3 py-1 bg-slate-900/80 border border-slate-700/60 rounded-lg text-xs font-mono text-slate-200';
            this.container.innerHTML = `
                <div class="flex items-center gap-1">
                    <span id="power-icon" class="text-amber-400">⚡</span>
                    <span id="power-readout">0 / 0 MW</span>
                </div>
                <div class="w-16 h-2 bg-slate-800 rounded overflow-hidden border border-slate-700">
                    <div id="power-bar-fill" class="h-full bg-emerald-500 transition-all duration-300" style="width: 100%"></div>
                </div>
                <span id="battery-indicator" class="text-sky-400 hidden">🔋 0%</span>
                <span id="power-status-badge" class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-950/80 text-emerald-400 border border-emerald-700/40">ONLINE</span>
            `;

            // Try to dock into top bar or fall back to body
            const topBar = document.getElementById('player-top-bar') || document.getElementById('top-bar');
            if (topBar) {
                topBar.appendChild(this.container);
            } else {
                document.body.appendChild(this.container);
            }
        }

        this.powerBarFill = document.getElementById('power-bar-fill');
        this.powerText = document.getElementById('power-readout');
        this.batteryIndicator = document.getElementById('battery-indicator');
        this.statusBadge = document.getElementById('power-status-badge');
    }

    public update(faction: number = 0): void {
        const prod = Math.round(PowerGridState.production[faction] || 0);
        const cons = Math.round(PowerGridState.consumption[faction] || 0);
        const status = PowerGridState.status[faction] || 'Normal';
        const battery = PowerGridState.batteryCharge[faction] || 0;
        const maxBattery = PowerGridState.maxBatteryCapacity[faction] || 0;

        if (this.powerText) {
            this.powerText.textContent = `${prod} / ${cons} MW`;
        }

        // Calculate fill percentage: ratio of production to demand
        let fillRatio = cons > 0 ? prod / cons : (prod > 0 ? 1 : 0);
        fillRatio = Math.max(0, Math.min(1.5, fillRatio));
        const fillPercent = Math.round((fillRatio / 1.5) * 100);

        if (this.powerBarFill) {
            this.powerBarFill.style.width = `${fillPercent}%`;
            if (status === 'Normal') {
                this.powerBarFill.className = 'h-full bg-emerald-500 transition-all duration-300';
            } else if (status === 'Brownout') {
                this.powerBarFill.className = 'h-full bg-amber-500 transition-all duration-300';
            } else {
                this.powerBarFill.className = 'h-full bg-rose-600 animate-pulse transition-all duration-300';
            }
        }

        if (this.statusBadge) {
            if (status === 'Normal') {
                this.statusBadge.textContent = 'ONLINE';
                this.statusBadge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-950/80 text-emerald-400 border border-emerald-700/40';
            } else if (status === 'Brownout') {
                this.statusBadge.textContent = 'BROWNOUT';
                this.statusBadge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-950/80 text-amber-400 border border-amber-700/40';
            } else {
                this.statusBadge.textContent = 'BLACKOUT';
                this.statusBadge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-950/80 text-rose-400 border border-rose-700/40 animate-pulse';
            }
        }

        if (this.batteryIndicator) {
            if (maxBattery > 0) {
                const battPct = Math.round((battery / maxBattery) * 100);
                this.batteryIndicator.classList.remove('hidden');
                this.batteryIndicator.textContent = `🔋 ${battPct}%`;
            } else {
                this.batteryIndicator.classList.add('hidden');
            }
        }
    }
}
