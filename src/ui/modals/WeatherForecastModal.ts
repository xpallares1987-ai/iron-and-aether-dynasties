import type { Game } from '../../Game';
import { GlobalCelestialState } from '../../ecs/Components';
import { WEATHER_INFO, type WeatherType } from '../../weather/WeatherManager';
import { refreshIcons } from '../IconHelper';

export class WeatherForecastModal {
    private modal: HTMLElement | null;
    private contentBody: HTMLElement | null;
    private closeBtn: HTMLElement | null;
    private game: Game;

    constructor(game: Game) {
        this.game = game;
        this.modal = document.getElementById('weather-forecast-modal');
        this.contentBody = document.getElementById('weather-forecast-content-body');
        this.closeBtn = document.getElementById('weather-forecast-modal-close');

        if (this.closeBtn) {
            this.closeBtn.addEventListener('click', () => {
                this.close();
            });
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
        return !!this.modal && !this.modal.classList.contains('hidden');
    }

    public render(): void {
        if (!this.contentBody) return;

        const almanac = this.game.weatherManager.getForecastAlmanac();
        const cur = almanac.current;
        const next = almanac.next;
        const curSeason = GlobalCelestialState.currentSeason;
        const isFrozen = this.game.mapManager.isWaterFrozen;

        const weatherTypes: WeatherType[] = ['Clear', 'Rain', 'Blizzard', 'Sandstorm', 'Thunderstorm'];

        const html = `
            <!-- Current Active Front Hero Banner -->
            <div style="background: linear-gradient(135deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.95)); border: 2px solid ${cur.color}; border-radius: 10px; padding: 20px; margin-bottom: 20px; box-shadow: 0 0 25px ${cur.color}33;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
                    <div style="display: flex; align-items: center; gap: 14px;">
                        <div style="background: ${cur.color}22; border: 2px solid ${cur.color}; border-radius: 50%; width: 64px; height: 64px; display: flex; align-items: center; justify-content: center;">
                            <i data-lucide="${cur.icon}" style="width: 36px; height: 36px; color: ${cur.color};"></i>
                        </div>
                        <div>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <h3 style="margin: 0; font-size: 1.5rem; color: #f8fafc;">${cur.name}</h3>
                                <span style="background: ${cur.color}33; color: ${cur.color}; border: 1px solid ${cur.color}; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;">ACTIVE FRONT</span>
                                ${isFrozen ? '<span style="background: #0284c7; color: #fff; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: bold;">❄️ RIVERS FROZEN</span>' : ''}
                            </div>
                            <p style="margin: 4px 0 0 0; color: #94a3b8; font-size: 0.95rem;">${cur.description}</p>
                        </div>
                    </div>
                    <div style="text-align: right;">
                        <div style="font-size: 0.8rem; color: #94a3b8;">Front Transitions In:</div>
                        <div style="font-size: 1.6rem; font-weight: bold; color: ${cur.color}; font-family: monospace;">${cur.timeRemaining}s</div>
                    </div>
                </div>

                <!-- Active Modifiers Grid -->
                <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 12px;">
                    <strong style="color: #fbbf24; font-size: 0.85rem; display: block; margin-bottom: 6px;">⚡ ACTIVE ELEMENTAL & COMBAT MODIFIERS:</strong>
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px;">
                        ${cur.effects.map(eff => `
                            <div style="display: flex; align-items: center; gap: 6px; color: #e2e8f0; font-size: 0.85rem;">
                                <span style="color: ${cur.color};">●</span> ${eff}
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <!-- Next Weather Front Radar -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px;">
                <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 8px; padding: 14px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                        <i data-lucide="compass" style="color: #38bdf8; width: 18px; height: 18px;"></i>
                        <strong style="color: #f8fafc; font-size: 0.95rem;">Incoming Weather Front</strong>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px;">
                        <i data-lucide="${next.icon}" style="width: 24px; height: 24px; color: ${next.color};"></i>
                        <div>
                            <div style="color: ${next.color}; font-weight: bold; font-size: 1rem;">${next.name}</div>
                            <div style="color: #94a3b8; font-size: 0.8rem;">Est. Arrival: in ${cur.timeRemaining} seconds</div>
                        </div>
                    </div>
                    <div style="color: #cbd5e1; font-size: 0.8rem; line-height: 1.4;">
                        ${next.description}
                    </div>
                </div>

                <div style="background: rgba(30, 41, 59, 0.7); border: 1px solid #475569; border-radius: 8px; padding: 14px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                        <i data-lucide="sun" style="color: #4ade80; width: 18px; height: 18px;"></i>
                        <strong style="color: #f8fafc; font-size: 0.95rem;">4-Season Planetary Cycle</strong>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-size: 0.9rem; color: #e2e8f0;">Current Season: <strong style="color: #4ade80;">${curSeason}</strong></span>
                        <span style="font-size: 0.8rem; color: #94a3b8; font-family: monospace;">${Math.max(0, Math.ceil(GlobalCelestialState.seasonTimer))}s remaining</span>
                    </div>
                    <div style="display: flex; gap: 6px;">
                        ${['Spring', 'Summer', 'Autumn', 'Winter'].map(s => {
                            const isCur = s === curSeason;
                            return `
                                <div style="flex: 1; text-align: center; padding: 6px; border-radius: 4px; background: ${isCur ? '#15803d' : 'rgba(15,23,42,0.8)'}; border: 1px solid ${isCur ? '#4ade80' : '#334155'};">
                                    <div style="font-size: 0.75rem; font-weight: bold; color: ${isCur ? '#fff' : '#94a3b8'};">${s}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>

            <!-- All Weather Fronts Almanac Reference -->
            <h4 style="margin: 0 0 10px 0; font-size: 1.05rem; color: #38bdf8; display: flex; align-items: center; gap: 6px;">
                <i data-lucide="book-open"></i> Complete Climate Encyclopedia
            </h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px;">
                ${weatherTypes.map(wType => {
                    const info = WEATHER_INFO[wType];
                    const isCurrent = wType === cur.id;
                    return `
                        <div style="background: rgba(15, 23, 42, 0.85); border: 1px solid ${isCurrent ? info.color : '#334155'}; border-radius: 6px; padding: 10px; ${isCurrent ? 'box-shadow: 0 0 10px ' + info.color + '44;' : ''}">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                                <div style="display: flex; align-items: center; gap: 6px;">
                                    <i data-lucide="${info.icon}" style="width: 16px; height: 16px; color: ${info.color};"></i>
                                    <strong style="color: ${info.color}; font-size: 0.9rem;">${info.name}</strong>
                                </div>
                                ${isCurrent ? '<span style="color: #4ade80; font-size: 0.7rem; font-weight: bold;">[NOW]</span>' : ''}
                            </div>
                            <p style="color: #94a3b8; font-size: 0.75rem; margin: 0 0 6px 0;">${info.description}</p>
                            <div style="font-size: 0.7rem; color: #cbd5e1;">
                                ${info.effects.map(e => `<div>• ${e}</div>`).join('')}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;

        this.contentBody.innerHTML = html;
        refreshIcons(this.contentBody);
    }
}
