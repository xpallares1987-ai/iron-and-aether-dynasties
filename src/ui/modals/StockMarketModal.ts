import type { Game } from '../../Game';
import { MAX_ENTITIES } from '../../core/Constants';
import { Masks, UnitType } from '../../ecs/Components';
import type { CommodityType } from '../../economy/EconomyManager';
import { refreshIcons } from '../IconHelper';

export class StockMarketModal {
    private game: Game;
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private toggleBtn: HTMLElement | null;
    private onUpdateCallback?: () => void;

    constructor(game: Game, onUpdateCallback?: () => void) {
        this.game = game;
        this.onUpdateCallback = onUpdateCallback;

        this.modal = document.getElementById('exchange-modal');
        this.contentBody = document.getElementById('exchange-content-body');
        this.closeBtn = document.getElementById('exchange-modal-close-btn');
        this.toggleBtn = document.getElementById('exchange-toggle-btn');

        if (this.toggleBtn) {
            this.toggleBtn.addEventListener('click', () => this.open());
        }

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => this.close());
        }
    }

    public open(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.remove('hidden');
        this.render();
    }

    public close(): void {
        if (!this.modal) return;
        this.game.audio.playUIClick();
        this.modal.classList.add('hidden');
    }

    public isOpen(): boolean {
        return this.modal !== null && !this.modal.classList.contains('hidden');
    }

    public update(): void {
        if (this.isOpen()) {
            this.render();
        }
    }

    private generateSparklineSvg(history: number[], strokeColor: string = '#38bdf8'): string {
        if (!history || history.length < 2) return '';
        const min = Math.min(...history);
        const max = Math.max(...history);
        const range = Math.max(1, max - min);
        const w = 120;
        const h = 28;
        const points = history.map((val, idx) => {
            const x = (idx / (history.length - 1)) * w;
            const y = h - ((val - min) / range) * (h - 8) - 4;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        return `<svg width="${w}" height="${h}" style="overflow: visible; display: inline-block; vertical-align: middle;"><polyline fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${points}" /></svg>`;
    }

    public render(): void {
        if (!this.contentBody) return;

        const p = this.game.economyManager.prices;
        const commodities: { id: CommodityType; name: string; icon: string; color: string }[] = [
            { id: 'wood', name: 'Timber (Wood)', icon: 'trees', color: '#10b981' },
            { id: 'stone', name: 'Granite (Stone)', icon: 'mountain', color: '#94a3b8' },
            { id: 'food', name: 'Rations (Food)', icon: 'wheat', color: '#f59e0b' },
            { id: 'mithril', name: 'Mithril Crystals', icon: 'sparkles', color: '#a855f7' }
        ];

        let html = `
            <!-- Live Commodity Exchange Cards -->
            <h3 style="margin: 0 0 10px 0; font-size: 1.1rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;">
                <i data-lucide="activity"></i> Live Commodity Spot Market
            </h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; margin-bottom: 20px;">
                ${commodities.map(c => {
                    const price = p[c.id];
                    const trend = price.buy - price.baseBuy;
                    const trendColor = trend > 0 ? '#ef4444' : (trend < 0 ? '#10b981' : '#94a3b8');
                    const trendText = trend > 0 ? `+${trend}g ↗` : (trend < 0 ? `${trend}g ↘` : 'Stable');
                    return `
                        <div style="background: rgba(30, 41, 59, 0.85); border: 1px solid #475569; border-radius: 8px; padding: 12px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                <div style="display: flex; align-items: center; gap: 6px; font-weight: bold; color: ${c.color}; font-size: 0.95rem;">
                                    <i data-lucide="${c.icon}"></i> ${c.name}
                                </div>
                                <span style="font-size: 0.75rem; font-weight: bold; color: ${trendColor};">${trendText}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                                <div>
                                    <div style="font-size: 0.75rem; color: #94a3b8;">Buy: <strong style="color: #f87171; font-size: 0.95rem;">${price.buy}g</strong></div>
                                    <div style="font-size: 0.75rem; color: #94a3b8;">Sell: <strong style="color: #4ade80; font-size: 0.95rem;">${price.sell}g</strong></div>
                                </div>
                                <div>${this.generateSparklineSvg(price.history, trendColor)}</div>
                            </div>

                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                                <button class="primary-btn mkt-buy-btn" data-res="${c.id}" data-amt="100" style="padding: 5px; font-size: 0.75rem; background: #0284c7;">
                                    Buy 100
                                </button>
                                <button class="secondary-btn mkt-sell-btn" data-res="${c.id}" data-amt="100" style="padding: 5px; font-size: 0.75rem; background: #059669;">
                                    Sell 100
                                </button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>

            <!-- 45-Second Futures Speculation Terminal -->
            <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <h3 style="margin: 0; font-size: 1.05rem; color: #f59e0b; display: flex; align-items: center; gap: 6px;">
                        <i data-lucide="hourglass"></i> Speculative Commodity Futures (45s Contracts)
                    </h3>
                    <span style="font-size: 0.75rem; color: #94a3b8;">Cost: 100g per contract • 2.5x leverage payout</span>
                </div>

                <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
                    ${commodities.map(c => `
                        <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 8px 12px; display: flex; align-items: center; gap: 8px;">
                            <span style="color: ${c.color}; font-size: 0.85rem; font-weight: bold;">${c.name}</span>
                            <button class="primary-btn fut-long-btn" data-res="${c.id}" style="padding: 3px 8px; font-size: 0.75rem; background: #16a34a;">
                                🐂 Long [100g]
                            </button>
                            <button class="secondary-btn fut-short-btn" data-res="${c.id}" style="padding: 3px 8px; font-size: 0.75rem; background: #dc2626;">
                                🐻 Short [100g]
                            </button>
                        </div>
                    `).join('')}
                </div>

                <!-- Active Futures Contracts -->
                ${this.game.economyManager.activeFutures.length > 0 ? `
                    <div style="border-top: 1px solid #334155; padding-top: 10px;">
                        <strong style="font-size: 0.8rem; color: #cbd5e1; display: block; margin-bottom: 6px;">Active Open Contracts:</strong>
                        <div style="display: flex; flex-direction: column; gap: 6px;">
                            ${this.game.economyManager.activeFutures.map(f => {
                                const curPrice = p[f.commodity].buy;
                                const diff = curPrice - f.strikePrice;
                                const inMoney = (f.type === 'long' && diff > 0) || (f.type === 'short' && diff < 0);
                                const pStatus = inMoney ? `<strong style="color: #4ade80;">IN THE MONEY (+${Math.abs(Math.round(f.cost * (Math.abs(diff)/f.strikePrice) * 2.5))}g)</strong>` : `<span style="color: #94a3b8;">Strike: ${f.strikePrice}g | Now: ${curPrice}g</span>`;
                                const pct = Math.round((f.timeRemaining / f.duration) * 100);
                                return `
                                    <div style="background: rgba(30, 41, 59, 0.9); border: 1px solid ${inMoney ? '#10b981' : '#64748b'}; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;">
                                        <div>
                                            <span style="font-weight: bold; color: ${f.type === 'long' ? '#4ade80' : '#f87171'}; font-size: 0.85rem;">
                                                ${f.type.toUpperCase()} ${f.commodity.toUpperCase()}
                                            </span>
                                            <div style="font-size: 0.75rem;">${pStatus}</div>
                                        </div>
                                        <div style="text-align: right; min-width: 100px;">
                                            <span style="font-size: 0.8rem; font-weight: bold; color: #38bdf8;">${Math.ceil(f.timeRemaining)}s</span>
                                            <div style="width: 100%; height: 4px; background: #334155; border-radius: 2px; margin-top: 3px; overflow: hidden;">
                                                <div style="width: ${pct}%; height: 100%; background: #38bdf8;"></div>
                                            </div>
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                ` : '<div style="font-size: 0.8rem; color: #64748b; font-style: italic;">No active futures contracts. Click Long (Bull) or Short (Bear) to hedge or speculate.</div>'}
            </div>

            <!-- Active Trade Routes & Caravan Dispatcher -->
            <div style="background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 8px; padding: 14px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <h3 style="margin: 0; font-size: 1.05rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;">
                        <i data-lucide="truck"></i> Trade Logistics & Caravan Fleet (${this.game.economyManager.tradeRoutes.length} Active Routes)
                    </h3>
                    <div style="display: flex; gap: 6px;">
                        <button class="primary-btn dispatch-mule-btn" style="padding: 4px 10px; font-size: 0.75rem; background: #f59e0b;">
                            + Pack Mule [60g,40w]
                        </button>
                        <button class="primary-btn dispatch-carriage-btn" style="padding: 4px 10px; font-size: 0.75rem; background: #2563eb;">
                            + Armored Carriage [120g,80w,30s]
                        </button>
                        <button class="primary-btn dispatch-steam-btn" style="padding: 4px 10px; font-size: 0.75rem; background: #7c3aed;">
                            + Steam Wagon [200g,140w,80s]
                        </button>
                    </div>
                </div>

                <!-- Routes Table -->
                ${this.game.economyManager.tradeRoutes.length > 0 ? `
                    <div style="display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto;">
                        ${this.game.economyManager.tradeRoutes.map(r => {
                            const tierIcons = ['📦', '🛡️', '🚂'];
                            const tierName = r.tier === 1 ? 'Pack Mule' : (r.tier === 2 ? 'Armored Carriage' : 'Heavy Steam Wagon');
                            return `
                                <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;">
                                    <div style="display: flex; align-items: center; gap: 8px;">
                                        <span style="font-size: 1.2rem;">${tierIcons[r.tier - 1]}</span>
                                        <div>
                                            <strong style="color: #f8fafc; font-size: 0.85rem;">${tierName}</strong>
                                            <div style="font-size: 0.75rem; color: #94a3b8;">Distance: ${r.distance}px • Base Cargo: ${r.cargoValue}g</div>
                                        </div>
                                    </div>
                                    <div style="text-align: right;">
                                        <span style="color: #4ade80; font-weight: bold; font-size: 0.9rem;">+${r.profitPerTrip} Gold / Trip</span>
                                        <div style="font-size: 0.75rem; color: #38bdf8;">Status: ${r.status}</div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                ` : '<div style="font-size: 0.8rem; color: #64748b; font-style: italic;">No active trade caravans. Click a Dispatch button above to deploy trade wagons between your marketplaces and neutral outposts.</div>'}
            </div>
        `;

        this.contentBody.innerHTML = html;

        // Attach Spot Buy/Sell Listeners
        this.contentBody.querySelectorAll('.mkt-buy-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const res = btn.getAttribute('data-res') as CommodityType;
                const amt = parseInt(btn.getAttribute('data-amt') || '100');
                this.game.audio.playUIClick();
                this.game.economyManager.buyCommodity(0, res, amt);
                this.render();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        });

        this.contentBody.querySelectorAll('.mkt-sell-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const res = btn.getAttribute('data-res') as CommodityType;
                const amt = parseInt(btn.getAttribute('data-amt') || '100');
                this.game.audio.playUIClick();
                this.game.economyManager.sellCommodity(0, res, amt);
                this.render();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        });

        // Attach Futures Contract Listeners
        this.contentBody.querySelectorAll('.fut-long-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const res = btn.getAttribute('data-res') as CommodityType;
                this.game.audio.playUIClick();
                this.game.economyManager.buyFuturesContract(0, 'long', res, 100);
                this.render();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        });

        this.contentBody.querySelectorAll('.fut-short-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const res = btn.getAttribute('data-res') as CommodityType;
                this.game.audio.playUIClick();
                this.game.economyManager.buyFuturesContract(0, 'short', res, 100);
                this.render();
                if (this.onUpdateCallback) this.onUpdateCallback();
            });
        });

        // Attach Caravan Dispatch Listeners
        const findHubs = () => {
            const markets: number[] = [];
            for (let i = 0; i < MAX_ENTITIES; i++) {
                if (Masks[i] !== 0 && (UnitType[i] === 107 || UnitType[i] === 5 || UnitType[i] === 10 || UnitType[i] === 106)) {
                    markets.push(i);
                }
            }
            return markets;
        };

        this.contentBody.querySelector('.dispatch-mule-btn')?.addEventListener('click', () => {
            const hubs = findHubs();
            if (hubs.length >= 2) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[1], 1);
            } else if (hubs.length === 1) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[0], 1);
            }
            this.render();
            if (this.onUpdateCallback) this.onUpdateCallback();
        });

        this.contentBody.querySelector('.dispatch-carriage-btn')?.addEventListener('click', () => {
            const hubs = findHubs();
            if (hubs.length >= 2) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[1], 2);
            } else if (hubs.length === 1) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[0], 2);
            }
            this.render();
            if (this.onUpdateCallback) this.onUpdateCallback();
        });

        this.contentBody.querySelector('.dispatch-steam-btn')?.addEventListener('click', () => {
            const hubs = findHubs();
            if (hubs.length >= 2) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[1], 3);
            } else if (hubs.length === 1) {
                this.game.economyManager.spawnCaravan(0, hubs[0], hubs[0], 3);
            }
            this.render();
            if (this.onUpdateCallback) this.onUpdateCallback();
        });

        refreshIcons(this.contentBody);
    }
}
