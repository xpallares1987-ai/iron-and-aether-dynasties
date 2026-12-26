import type { Game } from '../../Game';
import type { CommodityType } from '../../economy/EconomyManager';
import { refreshIcons } from '../IconHelper';
import { h, lucideIcon, svgNode } from '../dom';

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

    private buildSparklineSvg(history: number[], strokeColor: string = '#38bdf8'): SVGSVGElement | null {
        if (!history || history.length < 2) return null;
        const min = Math.min(...history);
        const max = Math.max(...history);
        const range = Math.max(1, max - min);
        const w = 120;
        const hPx = 28;
        const points = history.map((val, idx) => {
            const x = (idx / (history.length - 1)) * w;
            const y = hPx - ((val - min) / range) * (hPx - 8) - 4;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');

        const svg = svgNode('svg', { width: w, height: hPx }, 'overflow: visible; display: inline-block; vertical-align: middle;');
        svg.appendChild(svgNode('polyline', {
            fill: 'none',
            stroke: strokeColor,
            'stroke-width': 2.5,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            points,
        }));
        return svg;
    }

    public render(): void {
        if (!this.contentBody) return;

        const p = this.game.economyManager.prices;
        const me = this.game.localPlayerIndex;
        const myFutures = this.game.economyManager.activeFutures.filter(f => f.faction === me);
        const myRoutes = this.game.economyManager.tradeRoutes.filter(r => r.faction === me);
        const commodities: { id: CommodityType; name: string; icon: string; color: string }[] = [
            { id: 'wood', name: 'Timber (Wood)', icon: 'trees', color: '#10b981' },
            { id: 'stone', name: 'Granite (Stone)', icon: 'mountain', color: '#94a3b8' },
            { id: 'food', name: 'Rations (Food)', icon: 'wheat', color: '#f59e0b' },
            { id: 'mithril', name: 'Mithril Crystals', icon: 'sparkles', color: '#a855f7' }
        ];

        const issue = (name: 'exchangeBuy' | 'exchangeSell' | 'signFuturesContract' | 'dispatchCaravan', param?: string, value?: number) => {
            this.game.audio.playUIClick();
            this.game.requestUiAction(name, { param, value });
            this.render();
            if (this.onUpdateCallback) this.onUpdateCallback();
        };

        // 1. Live Commodity Spot Market
        const spotHeading = h('h3', { style: 'margin: 0 0 10px 0; font-size: 1.1rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;' },
            lucideIcon('activity'),
            ' Live Commodity Spot Market',
        );

        const spotGrid = h('div', { style: 'display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; margin-bottom: 20px; font-variant-numeric: tabular-nums;' },
            ...commodities.map(c => {
                const price = p[c.id];
                const trend = price.buy - price.baseBuy;
                const trendColor = trend > 0 ? '#ef4444' : (trend < 0 ? '#10b981' : '#94a3b8');
                const trendText = trend > 0 ? `+${trend}g ↗` : (trend < 0 ? `${trend}g ↘` : 'Stable');
                const spark = this.buildSparklineSvg(price.history, trendColor);

                return h('div', { style: 'background: rgba(30, 41, 59, 0.85); border: 1px solid #475569; border-radius: 8px; padding: 12px;' },
                    h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;' },
                        h('div', { style: `display: flex; align-items: center; gap: 6px; font-weight: bold; color: ${c.color}; font-size: 0.95rem;` },
                            lucideIcon(c.icon),
                            c.name,
                        ),
                        h('span', { style: `font-size: 0.75rem; font-weight: bold; color: ${trendColor};` }, trendText),
                    ),
                    h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;' },
                        h('div', null,
                            h('div', { style: 'font-size: 0.75rem; color: #94a3b8;' }, 'Buy: ', h('strong', { style: 'color: #f87171; font-size: 0.95rem;' }, `${price.buy}g`)),
                            h('div', { style: 'font-size: 0.75rem; color: #94a3b8;' }, 'Sell: ', h('strong', { style: 'color: #4ade80; font-size: 0.95rem;' }, `${price.sell}g`)),
                        ),
                        h('div', null, spark),
                    ),
                    h('div', { style: 'display: grid; grid-template-columns: 1fr 1fr; gap: 6px;' },
                        h('button', {
                            className: 'primary-btn mkt-buy-btn',
                            style: 'padding: 5px; font-size: 0.75rem; background: #0284c7;',
                            onClick: () => issue('exchangeBuy', c.id),
                        }, 'Buy 100'),
                        h('button', {
                            className: 'secondary-btn mkt-sell-btn',
                            style: 'padding: 5px; font-size: 0.75rem; background: #059669;',
                            onClick: () => issue('exchangeSell', c.id),
                        }, 'Sell 100'),
                    ),
                );
            }),
        );

        // 2. Speculative Futures Terminal
        const futuresSection = h('div', { style: 'background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 8px; padding: 14px; margin-bottom: 20px; font-variant-numeric: tabular-nums;' },
            h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;' },
                h('h3', { style: 'margin: 0; font-size: 1.05rem; color: #f59e0b; display: flex; align-items: center; gap: 6px;' },
                    lucideIcon('hourglass'),
                    ' Speculative Commodity Futures (45s Contracts)',
                ),
                h('span', { style: 'font-size: 0.75rem; color: #94a3b8;' }, 'Cost: 100g per contract • 2.5x leverage payout'),
            ),
            h('div', { style: 'display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;' },
                ...commodities.map(c => h('div', { style: 'background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 8px 12px; display: flex; align-items: center; gap: 8px;' },
                    h('span', { style: `color: ${c.color}; font-size: 0.85rem; font-weight: bold;` }, c.name),
                    h('button', {
                        className: 'primary-btn fut-long-btn',
                        style: 'padding: 3px 8px; font-size: 0.75rem; background: #16a34a;',
                        onClick: () => issue('signFuturesContract', c.id, 1),
                    }, '🐂 Long [100g]'),
                    h('button', {
                        className: 'secondary-btn fut-short-btn',
                        style: 'padding: 3px 8px; font-size: 0.75rem; background: #dc2626;',
                        onClick: () => issue('signFuturesContract', c.id, 0),
                    }, '🐻 Short [100g]'),
                )),
            ),
            myFutures.length > 0
                ? h('div', { style: 'border-top: 1px solid #334155; padding-top: 10px;' },
                    h('strong', { style: 'font-size: 0.8rem; color: #cbd5e1; display: block; margin-bottom: 6px;' }, 'Active Open Contracts:'),
                    h('div', { style: 'display: flex; flex-direction: column; gap: 6px;' },
                        ...myFutures.map(f => {
                            const curPrice = p[f.commodity].buy;
                            const diff = curPrice - f.strikePrice;
                            const inMoney = (f.type === 'long' && diff > 0) || (f.type === 'short' && diff < 0);
                            const pct = Math.round((f.timeRemaining / f.duration) * 100);
                            return h('div', {
                                style: `background: rgba(30, 41, 59, 0.9); border: 1px solid ${inMoney ? '#10b981' : '#64748b'}; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;`,
                            },
                                h('div', null,
                                    h('span', { style: `font-weight: bold; color: ${f.type === 'long' ? '#4ade80' : '#f87171'}; font-size: 0.85rem;` },
                                        `${f.type.toUpperCase()} ${f.commodity.toUpperCase()}`,
                                    ),
                                    h('div', { style: 'font-size: 0.75rem;' },
                                        inMoney
                                            ? h('strong', { style: 'color: #4ade80;' }, `IN THE MONEY (+${Math.abs(Math.round(f.cost * (Math.abs(diff) / f.strikePrice) * 2.5))}g)`)
                                            : h('span', { style: 'color: #94a3b8;' }, `Strike: ${f.strikePrice}g | Now: ${curPrice}g`),
                                    ),
                                ),
                                h('div', { style: 'text-align: right; min-width: 100px;' },
                                    h('span', { style: 'font-size: 0.8rem; font-weight: bold; color: #38bdf8;' }, `${Math.ceil(f.timeRemaining)}s`),
                                    h('div', { style: 'width: 100%; height: 4px; background: #334155; border-radius: 2px; margin-top: 3px; overflow: hidden;' },
                                        h('div', { style: `width: ${pct}%; height: 100%; background: #38bdf8;` }),
                                    ),
                                ),
                            );
                        }),
                    ),
                )
                : h('div', { style: 'font-size: 0.8rem; color: #64748b; font-style: italic;' }, 'No active futures contracts. Click Long (Bull) or Short (Bear) to hedge or speculate.'),
        );

        // 3. Trade Logistics & Caravan Fleet
        const tierIcons = ['📦', '🛡️', '🚂'];
        const routesSection = h('div', { style: 'background: rgba(15, 23, 42, 0.8); border: 1px solid #334155; border-radius: 8px; padding: 14px; font-variant-numeric: tabular-nums;' },
            h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;' },
                h('h3', { style: 'margin: 0; font-size: 1.05rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;' },
                    lucideIcon('truck'),
                    ` Trade Logistics & Caravan Fleet (${myRoutes.length} Active Routes)`,
                ),
                h('div', { style: 'display: flex; gap: 6px;' },
                    h('button', {
                        className: 'primary-btn dispatch-mule-btn',
                        style: 'padding: 4px 10px; font-size: 0.75rem; background: #f59e0b;',
                        onClick: () => issue('dispatchCaravan', undefined, 1),
                    }, '+ Pack Mule [60g,40w]'),
                    h('button', {
                        className: 'primary-btn dispatch-carriage-btn',
                        style: 'padding: 4px 10px; font-size: 0.75rem; background: #2563eb;',
                        onClick: () => issue('dispatchCaravan', undefined, 2),
                    }, '+ Armored Carriage [120g,80w,30s]'),
                    h('button', {
                        className: 'primary-btn dispatch-steam-btn',
                        style: 'padding: 4px 10px; font-size: 0.75rem; background: #7c3aed;',
                        onClick: () => issue('dispatchCaravan', undefined, 3),
                    }, '+ Steam Wagon [200g,140w,80s]'),
                ),
            ),
            myRoutes.length > 0
                ? h('div', { style: 'display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto;' },
                    ...myRoutes.map(r => {
                        const tierName = r.tier === 1 ? 'Pack Mule' : (r.tier === 2 ? 'Armored Carriage' : 'Heavy Steam Wagon');
                        return h('div', { style: 'background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 6px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center;' },
                            h('div', { style: 'display: flex; align-items: center; gap: 8px;' },
                                h('span', { style: 'font-size: 1.2rem;' }, tierIcons[r.tier - 1] ?? '📦'),
                                h('div', null,
                                    h('strong', { style: 'color: #f8fafc; font-size: 0.85rem;' }, tierName),
                                    h('div', { style: 'font-size: 0.75rem; color: #94a3b8;' }, `Distance: ${r.distance}px • Base Cargo: ${r.cargoValue}g`),
                                ),
                            ),
                            h('div', { style: 'text-align: right;' },
                                h('span', { style: 'color: #4ade80; font-weight: bold; font-size: 0.9rem;' }, `+${r.profitPerTrip} Gold / Trip`),
                                h('div', { style: 'font-size: 0.75rem; color: #38bdf8;' }, `Status: ${r.status}`),
                            ),
                        );
                    }),
                )
                : h('div', { style: 'font-size: 0.8rem; color: #64748b; font-style: italic;' }, 'No active trade caravans. Click a Dispatch button above to deploy trade wagons between your marketplaces and neutral outposts.'),
        );

        this.contentBody.replaceChildren(spotHeading, spotGrid, futuresSection, routesSection);
        refreshIcons(this.contentBody);
    }
}
