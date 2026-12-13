import { WorldCampaignManager, type ProvinceNode, BUILDING_CATALOG, type ProvinceBuildingType } from './WorldCampaignManager';
import { DOCTRINES } from './Doctrines';
import { ITEM_DATABASE } from '../items/ItemDatabase';
import { escapeHtml } from '../network/sanitize';
import { CAMPAIGN_PACING, isProvinceInOpenAct, provinceTurnIncome } from './CampaignPacing';
import { actForProvince } from './story/Lore';
import { isFinalChoiceId, prologueFor } from './story/Chronicle';
import type { ChronicleEntry } from './story/Chronicle';


/** Renders 0-5 stars; tolerates corrupt/negative ranks from old saves instead of throwing RangeError. */
function starRating(rank: unknown): string {
    const n = Math.max(0, Math.min(5, Math.floor(Number(rank) || 0)));
    return '★'.repeat(n);
}
export class WorldCampaignUI {
    public manager: WorldCampaignManager;
    private container: HTMLElement;
    private onLaunchBattleCallback: (province: ProvinceNode, isDefending: boolean) => void;
    private onExitCallback: () => void;
    public selectedProvinceId: string | null = null;

    constructor(
        containerId: string, 
        onLaunchBattle: (province: ProvinceNode, isDefending: boolean) => void,
        onExit: () => void
    ) {
        this.manager = new WorldCampaignManager();
        this.container = document.getElementById(containerId) || document.body;
        this.onLaunchBattleCallback = onLaunchBattle;
        this.onExitCallback = onExit;
    }

    public show() {
        this.container.classList.remove('hidden');
        this.render();
        if (!this.manager.prologueSeen) {
            this.openChronicleModal(prologueFor(this.manager.playerFaction), () => {
                this.manager.markPrologueSeen();
                this.openDilemmaIfAny();
            });
            return;
        }
        this.openDilemmaIfAny();
    }

    private openDilemmaIfAny() {
        if (this.manager.activeDilemma) this.openDilemmaModal();
    }

    /** A page of Ysolde's chronicle. Built with textContent: the text is never parsed as HTML. */
    private openChronicleModal(entry: ChronicleEntry, onClose?: () => void) {
        const modal = document.getElementById('chronicle-modal');
        const content = document.getElementById('chronicle-modal-content');
        if (!modal || !content) { onClose?.(); return; }

        content.replaceChildren();
        const heading = document.createElement('h2');
        heading.style.cssText = 'margin: 0 0 4px; color: #fbbf24; font-size: 1.5rem; font-family: Georgia, serif; text-align: center;';
        heading.textContent = entry.title;
        const byline = document.createElement('div');
        byline.style.cssText = 'text-align: center; color: #a1a1aa; font-size: 0.8rem; font-style: italic; margin-bottom: 16px;';
        byline.textContent = 'From the chronicle of Ysolde Marrow';
        content.append(heading, byline);
        for (const text of entry.paragraphs) {
            const para = document.createElement('p');
            para.style.cssText = 'color: #e7e5e4; font-family: Georgia, serif; font-size: 1rem; line-height: 1.55; margin: 0 0 12px;';
            para.textContent = text;
            content.append(para);
        }
        const button = document.createElement('button');
        button.className = 'primary-btn';
        button.style.cssText = 'display: block; margin: 18px auto 0; padding: 10px 28px; font-weight: bold;';
        button.textContent = 'Continue';
        button.addEventListener('click', () => {
            modal.classList.add('hidden');
            onClose?.();
        });
        content.append(button);
        modal.classList.remove('hidden');
        button.focus();
    }

    public hide() {
        this.container.classList.add('hidden');
    }

    public render() {
        this.container.innerHTML = `
            <div id="conquest-screen" style="position: absolute; inset: 0; background: radial-gradient(circle at center, #1e1b18 0%, #0d0c0a 100%); color: #f3f4f6; font-family: sans-serif; display: flex; flex-direction: column; overflow: hidden; z-index: 9999;">
                
                <!-- Strategic Top Bar -->
                <div style="background: rgba(20, 18, 15, 0.95); border-bottom: 2px solid #854d0e; padding: 10px 24px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 15px rgba(0,0,0,0.6);">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <button id="conquest-back-btn" class="secondary-btn" style="padding: 6px 14px; font-size: 0.85rem; border-color: #854d0e;">
                            ← Main Menu
                        </button>
                        <div style="display: flex; flex-direction: column;">
                            <span style="font-size: 1.3rem; font-weight: bold; color: #fbbf24; letter-spacing: 1px;">GRAND STRATEGIC CAMPAIGN</span>
                            <span style="font-size: 0.8rem; color: #a1a1aa;">Turn ${this.manager.turnNumber} | ${escapeHtml(this.manager.playerFaction)} Imperial Realm</span>
                        </div>
                    </div>

                    <!-- Active Omen Badge (If Active) -->
                    ${this.manager.activeOmen ? `
                        <div style="display: flex; align-items: center; gap: 8px; background: rgba(147, 51, 234, 0.2); border: 1px solid #a855f7; padding: 4px 12px; border-radius: 6px; font-size: 0.8rem;" title="${escapeHtml(this.manager.activeOmen.description)}">
                            <span style="color: #c084fc; font-weight: bold;">🔮 ${escapeHtml(this.manager.activeOmen.title)}</span>
                            <span style="color: #e9d5ff;">(${escapeHtml(this.manager.activeOmen.durationTurns)} turns)</span>
                        </div>
                    ` : ''}

                    <!-- Treasury & War Glory -->
                    <div style="display: flex; align-items: center; gap: 20px; background: rgba(0,0,0,0.5); padding: 6px 18px; border-radius: 6px; border: 1px solid rgba(251, 191, 36, 0.3);">
                        <div style="display: flex; align-items: center; gap: 6px; color: #fbbf24; font-weight: bold;">
                            <span>⚡ Glory:</span>
                            <span id="conquest-glory-val" style="font-size: 1.1rem;">${this.manager.warGlory}</span>
                        </div>
                        <div style="width: 1px; height: 18px; background: rgba(255,255,255,0.2);"></div>
                        <div style="display: flex; align-items: center; gap: 6px; color: #facc15;">
                            <span>💰 Gold:</span>
                            <span id="conquest-gold-val">${this.manager.treasuryGold}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 6px; color: #4ade80;">
                            <span>🌲 Wood:</span>
                            <span id="conquest-wood-val">${this.manager.treasuryWood}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 6px; color: #93c5fd;">
                            <span>⛏️ Stone:</span>
                            <span id="conquest-stone-val">${this.manager.treasuryStone}</span>
                        </div>
                    </div>

                    <!-- Strategic Actions -->
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <button id="conquest-doctrines-btn" class="primary-btn" style="background: #d97706; padding: 7px 16px; font-weight: bold; font-size: 0.9rem;">
                            📜 Doctrines
                        </button>
                        <button id="conquest-army-btn" class="secondary-btn" style="padding: 7px 14px; font-size: 0.9rem;">
                            🛡️ Vanguard & Hero
                        </button>
                        <button id="conquest-end-turn-btn" class="primary-btn" style="background: #2563eb; padding: 7px 20px; font-weight: bold; font-size: 0.9rem;">
                            ⏳ End Strategic Turn
                        </button>
                    </div>
                </div>

                <!-- Main Interactive Map Canvas / SVG Area -->
                <div id="world-map-viewport" style="position: relative; flex: 1; overflow: hidden; background: radial-gradient(circle at center, #272018 0%, #151310 100%);">
                    
                    <!-- SVG Connection Lines -->
                    <svg id="conquest-routes-svg" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;">
                        <!-- Injected via renderRoutes() -->
                    </svg>

                    <!-- Province Nodes Layer -->
                    <div id="conquest-nodes-container" style="position: absolute; inset: 0;">
                        <!-- Injected via renderNodes() -->
                    </div>

                    <!-- Slide-Out Province Detail Drawer -->
                    <div id="province-detail-drawer" class="hidden" style="position: absolute; bottom: 20px; right: 20px; width: 380px; background: rgba(20, 18, 15, 0.96); border: 2px solid #854d0e; border-radius: 8px; padding: 18px; box-shadow: 0 8px 30px rgba(0,0,0,0.8); z-index: 100;">
                        <!-- Injected via selectProvince() -->
                    </div>

                    <!-- Counter Attack Alert Banner -->
                    ${this.manager.pendingCounterAttackProvinceId ? `
                        <div style="position: absolute; top: 20px; left: 50%; transform: translateX(-50%); background: #ef4444; color: #fff; padding: 10px 24px; border-radius: 6px; font-weight: bold; box-shadow: 0 4px 20px rgba(239, 68, 68, 0.6); display: flex; align-items: center; gap: 12px; animation: pulse 1.5s infinite; z-index: 50;">
                            <span>⚠️ INCOMING ENEMY ASSAULT ON ${escapeHtml(this.manager.provinces.get(this.manager.pendingCounterAttackProvinceId)?.name.toUpperCase())}!</span>
                            <button id="defend-battle-quick-btn" class="primary-btn" style="background: #991b1b; padding: 4px 12px; font-size: 0.85rem;">Defend Province</button>
                        </div>
                    ` : ''}
                </div>

                <!-- Strategic Turn Dilemma Modal -->
                <div id="dilemma-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 650px; width: 90%; padding: 25px; text-align: left; background: #181512; border: 2px solid #fbbf24;">
                        <div id="dilemma-modal-content">
                            <!-- Injected dynamically -->
                        </div>
                    </div>
                </div>

                <!-- Chronicle Modal (prologue, turn chronicle, epilogue) -->
                <div id="chronicle-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 620px; width: 90%; padding: 28px; text-align: left; background: #14110e; border: 2px solid #a16207;">
                        <div id="chronicle-modal-content"></div>
                    </div>
                </div>

                <!-- Battle Resolution Modal (Auto-Resolve vs Real-Time RTS Match) -->
                <div id="battle-resolution-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 680px; width: 90%; padding: 25px; text-align: left; background: #181512; border: 2px solid #854d0e;">
                        <div id="battle-resolution-content">
                            <!-- Injected dynamically -->
                        </div>
                    </div>
                </div>

                <!-- Building Construction Picker Modal -->
                <div id="construction-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 780px; width: 92%; padding: 25px; text-align: left; background: #181512; border: 2px solid #854d0e;">
                        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #854d0e; padding-bottom: 8px; margin-bottom: 15px;">
                            <h3 style="margin: 0; color: #fbbf24; font-size: 1.4rem;">Construct Provincial Infrastructure</h3>
                            <button id="construction-close-btn" class="icon-btn" style="padding: 4px 8px;">✕</button>
                        </div>
                        <div id="construction-list" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; max-height: 440px; overflow-y: auto;">
                            <!-- Injected dynamically -->
                        </div>
                    </div>
                </div>

                <!-- War Doctrines Modal Overlay -->
                <div id="doctrines-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 800px; width: 92%; padding: 25px; text-align: left;">
                        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #854d0e; padding-bottom: 10px; margin-bottom: 18px;">
                            <div>
                                <h2 style="margin: 0; color: #fbbf24; font-size: 1.8rem;">Strategic War Doctrines</h2>
                                <div style="font-size: 0.85rem; color: #a1a1aa;">Spend War Glory to research empire-wide military, arcane, and fortification doctrines.</div>
                            </div>
                            <div style="display: flex; align-items: center; gap: 15px;">
                                <span style="color: #fbbf24; font-weight: bold;">Available Glory: ⚡ <span id="doctrine-modal-glory">${this.manager.warGlory}</span></span>
                                <button id="doctrines-close-btn" class="icon-btn" style="padding: 4px 8px;">✕</button>
                            </div>
                        </div>
                        <div id="doctrines-tree-container" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; max-height: 480px; overflow-y: auto;">
                            <!-- Injected dynamically -->
                        </div>
                    </div>
                </div>

                <!-- Army & Hero Modal Overlay -->
                <div id="army-hero-modal" class="overlay hidden">
                    <div class="menu-content" style="max-width: 750px; width: 90%; padding: 25px; text-align: left;">
                        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #854d0e; padding-bottom: 10px; margin-bottom: 18px;">
                            <h2 style="margin: 0; color: #fbbf24; font-size: 1.8rem;">Empire Vanguard & Hero</h2>
                            <button id="army-hero-close-btn" class="icon-btn" style="padding: 4px 8px;">✕</button>
                        </div>
                        <div id="army-hero-content" style="display: flex; flex-direction: column; gap: 20px;">
                            <!-- Injected dynamically -->
                        </div>
                    </div>
                </div>

            </div>
        `;

        this.bindEvents();
        this.renderRoutes();
        this.renderNodes();
    }

    private renderRoutes() {
        const svg = document.getElementById('conquest-routes-svg');
        if (!svg) return;

        let linesHtml = '';
        const drawnPairs = new Set<string>();

        for (const prov of this.manager.provinces.values()) {
            for (const neighborId of prov.neighbors) {
                const neighbor = this.manager.provinces.get(neighborId);
                if (!neighbor) continue;

                const pairKey = [prov.id, neighborId].sort().join('-');
                if (drawnPairs.has(pairKey)) continue;
                drawnPairs.add(pairKey);

                const isPlayerFrontier = (prov.owner === 0 && neighbor.owner === 1) || (prov.owner === 1 && neighbor.owner === 0);
                const strokeColor = isPlayerFrontier ? '#f59e0b' : (prov.owner === 0 ? '#3b82f6' : '#ef4444');
                const strokeDash = isPlayerFrontier ? '5,5' : 'none';

                linesHtml += `
                    <line x1="${prov.x}" y1="${prov.y}" x2="${neighbor.x}" y2="${neighbor.y}" 
                          stroke="${strokeColor}" stroke-width="${isPlayerFrontier ? 3 : 2}" 
                          stroke-dasharray="${strokeDash}" opacity="0.6" />
                `;
            }
        }
        svg.innerHTML = linesHtml;
    }

    private renderNodes() {
        const container = document.getElementById('conquest-nodes-container');
        if (!container) return;

        let nodesHtml = '';
        for (const prov of this.manager.provinces.values()) {
            const isPlayer = prov.owner === 0;
            const canInvade = !isPlayer && this.manager.canInvade(prov.id);
            const isTargeted = this.manager.pendingCounterAttackProvinceId === prov.id;
            const borderColor = isPlayer ? '#3b82f6' : (canInvade ? '#fbbf24' : '#ef4444');
            const totalGarrison = prov.garrison.reduce((sum, g) => sum + g.count, 0);
            const buildingsCount = prov.buildings ? prov.buildings.length : 0;

            nodesHtml += `
                <div class="province-node" data-id="${escapeHtml(prov.id)}" style="
                    position: absolute; 
                    left: ${prov.x - 32}px; 
                    top: ${prov.y - 32}px; 
                    width: 64px; 
                    height: 64px; 
                    border-radius: 50%; 
                    background: ${isPlayer ? 'radial-gradient(circle, #1e3a8a 0%, #172554 100%)' : 'radial-gradient(circle, #7f1d1d 0%, #450a0a 100%)'}; 
                    border: 3px solid ${borderColor}; 
                    box-shadow: 0 0 15px ${borderColor}88; 
                    display: flex; 
                    flex-direction: column; 
                    align-items: center; 
                    justify-content: center; 
                    cursor: pointer; 
                    transition: transform 0.2s, box-shadow 0.2s;
                    user-select: none;
                    ${isTargeted ? 'animation: pulse 1s infinite;' : ''}
                ">
                    <div style="font-size: 1.1rem;">${prov.isCapital ? '👑' : (prov.biome === 'Forest' ? '🌲' : (prov.biome === 'Mountain' ? '⛰️' : (prov.biome === 'Coastal' ? '⚓' : (prov.biome === 'Volcanic' ? '🌋' : '🛡️'))))}</div>
                    <div style="display: flex; gap: 4px; margin-top: 2px;">
                        <span style="font-size: 0.65rem; font-weight: bold; color: #fff; background: rgba(0,0,0,0.6); padding: 1px 4px; border-radius: 3px;">
                            ⚔️ ${totalGarrison}
                        </span>
                        ${buildingsCount > 0 ? `<span style="font-size: 0.65rem; color: #facc15; background: rgba(0,0,0,0.6); padding: 1px 4px; border-radius: 3px;">🏛️ ${buildingsCount}</span>` : ''}
                    </div>
                    <div style="position: absolute; bottom: -18px; font-size: 0.7rem; font-weight: bold; color: #f3f4f6; text-shadow: 1px 1px 3px #000; white-space: nowrap;">
                        ${escapeHtml(prov.name)}
                    </div>
                </div>
            `;
        }
        container.innerHTML = nodesHtml;

        container.querySelectorAll('.province-node').forEach(el => {
            el.addEventListener('click', () => {
                const pId = el.getAttribute('data-id')!;
                this.selectProvince(pId);
            });
            el.addEventListener('mouseenter', () => {
                (el as HTMLElement).style.transform = 'scale(1.15)';
            });
            el.addEventListener('mouseleave', () => {
                (el as HTMLElement).style.transform = 'scale(1.0)';
            });
        });
    }

    private selectProvince(provinceId: string) {
        this.selectedProvinceId = provinceId;
        const prov = this.manager.provinces.get(provinceId);
        const drawer = document.getElementById('province-detail-drawer');
        if (!prov || !drawer) return;

        const isPlayer = prov.owner === 0;
        const canInvade = !isPlayer && this.manager.canInvade(provinceId);
        const isDefending = this.manager.pendingCounterAttackProvinceId === provinceId;
        const totalGarrison = prov.garrison.reduce((sum, g) => sum + g.count, 0);
        const buildings = prov.buildings || [];
        const turnIncome = provinceTurnIncome(prov.income);
        const pacifying = isPlayer && (prov.unrestTurns ?? 0) > 0;
        const provinceAct = actForProvince(provinceId);
        const actLocked = !isPlayer && !isProvinceInOpenAct(provinceId, this.manager.actReached);
        const lockedText = actLocked && provinceAct
            ? `🔒 Act ${provinceAct.number} - ${escapeHtml(provinceAct.title)}: opens from turn ${CAMPAIGN_PACING.actOpensAtTurn[provinceAct.number]} once the current act is won`
            : '🔒 Must capture an adjacent border territory first';

        drawer.classList.remove('hidden');
        drawer.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                <div>
                    <h3 style="margin: 0; color: ${isPlayer ? '#60a5fa' : '#f87171'}; font-size: 1.2rem;">${escapeHtml(prov.name)}</h3>
                    <div style="font-size: 0.8rem; color: #a1a1aa;">Biome: ${escapeHtml(prov.biome)} | Control: ${isPlayer ? 'Friendly Territory' : 'Enemy Controlled'}</div>
                </div>
                <button id="drawer-close-btn" class="icon-btn" style="padding: 2px 6px;">✕</button>
            </div>

            ${prov.landmark ? `
                <div style="background: rgba(251, 191, 36, 0.1); border-left: 3px solid #fbbf24; padding: 6px 10px; border-radius: 0 4px 4px 0; margin-bottom: 10px; font-size: 0.8rem;">
                    <strong style="color: #fbbf24;">🏛️ ${escapeHtml(prov.landmark.name)}:</strong> ${escapeHtml(prov.landmark.description)}
                </div>
            ` : ''}

            <!-- Income Breakdown -->
            <div style="display: flex; justify-content: space-between; background: rgba(0,0,0,0.4); padding: 6px 10px; border-radius: 4px; margin-bottom: 10px; font-size: 0.8rem;">
                <span style="color: #facc15;">💰 +${turnIncome.gold}</span>
                <span style="color: #4ade80;">🌲 +${turnIncome.wood}</span>
                <span style="color: #93c5fd;">⛏️ +${turnIncome.stone}</span>
                <span style="color: #fbbf24;">⚡ +${turnIncome.glory}</span>
                ${pacifying ? `<span style="color: #f87171;">⏳ Pacifying: no tribute for ${prov.unrestTurns} turn(s)</span>` : ''}
            </div>

            <!-- 3-Slot Modular Province Infrastructure -->
            <div style="margin-bottom: 12px; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; padding: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-size: 0.8rem; font-weight: bold; color: #fbbf24;">🏛️ Infrastructure (${buildings.length}/3 Slots)</span>
                    ${isPlayer && buildings.length < 3 ? `<button id="open-construct-modal-btn" class="secondary-btn" style="padding: 2px 8px; font-size: 0.75rem;">+ Build</button>` : ''}
                </div>
                <div style="display: flex; flex-direction: column; gap: 4px;">
                    ${buildings.length === 0 ? `<div style="font-size: 0.75rem; color: #71717a; font-style: italic;">No infrastructure constructed in this province.</div>` : ''}
                    ${buildings.map((b, idx) => {
                        const def = BUILDING_CATALOG[b];
                        return `
                            <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.05); padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">
                                <div>
                                    <strong style="color: #f3f4f6;">${def?.name || b}</strong>
                                    <div style="font-size: 0.7rem; color: #a1a1aa;">${def?.description}</div>
                                </div>
                                ${isPlayer ? `<button class="demolish-bld-btn" data-slot="${idx}" style="background: none; border: none; color: #ef4444; cursor: pointer; font-size: 0.8rem;" title="Demolish (50% Refund)">❌</button>` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            <!-- Garrison Section -->
            <div style="margin-bottom: 12px;">
                <div style="display: flex; justify-content: space-between; font-size: 0.85rem; font-weight: bold; margin-bottom: 4px;">
                    <span>Defending Garrison (${totalGarrison} Troops)</span>
                    ${isPlayer ? `<button id="draft-garrison-btn" class="secondary-btn" style="padding: 2px 8px; font-size: 0.75rem;">+ Draft (100g, 50w)</button>` : ''}
                </div>
                <div style="display: flex; flex-direction: column; gap: 4px; max-height: 80px; overflow-y: auto;">
                    ${prov.garrison.map(g => `
                        <div style="display: flex; justify-content: space-between; background: rgba(255,255,255,0.05); padding: 3px 8px; border-radius: 4px; font-size: 0.75rem;">
                            <span>${g.count}x Battalion (Type ${g.unitType})</span>
                            <span style="color: #fbbf24;">${starRating(g.rank)}</span>
                        </div>
                    `).join('')}
                </div>
            </div>

            <!-- Strategic Action Button -->
            <div>
                ${canInvade ? `
                    <button id="open-battle-modal-btn" class="primary-btn" style="width: 100%; padding: 8px; font-weight: bold; background: #dc2626;">
                        ⚔️ Contest Province (Battle / Auto-Resolve)
                    </button>
                ` : (isDefending ? `
                    <button id="open-defend-modal-btn" class="primary-btn" style="width: 100%; padding: 8px; font-weight: bold; background: #ea580c;">
                        🛡️ Defend Province (Battle / Auto-Resolve)
                    </button>
                ` : (isPlayer ? `
                    <div style="text-align: center; font-size: 0.8rem; color: #4ade80; padding: 4px;">✓ Fortified Province Under Imperial Rule</div>
                ` : `
                    <div style="text-align: center; font-size: 0.8rem; color: #ef4444; padding: 4px;">${lockedText}</div>
                `))}
            </div>
        `;

        document.getElementById('drawer-close-btn')?.addEventListener('click', () => {
            drawer.classList.add('hidden');
        });

        document.getElementById('open-construct-modal-btn')?.addEventListener('click', () => {
            this.openConstructionModal(provinceId);
        });

        drawer.querySelectorAll('.demolish-bld-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const slot = parseInt(btn.getAttribute('data-slot')!, 10);
                if (this.manager.demolishProvinceBuilding(provinceId, slot)) {
                    this.updateTreasuryDisplay();
                    this.selectProvince(provinceId);
                    this.renderNodes();
                }
            });
        });

        document.getElementById('draft-garrison-btn')?.addEventListener('click', () => {
            const drafted = this.manager.recruitGarrison(provinceId, 0, 100, 50);
            if (drafted) {
                this.updateTreasuryDisplay();
                this.selectProvince(provinceId);
                this.renderNodes();
            } else {
                alert('Insufficient treasury Gold (100) or Wood (50) to draft garrison.');
            }
        });

        document.getElementById('open-battle-modal-btn')?.addEventListener('click', () => {
            this.openBattleResolutionModal(provinceId, false);
        });

        document.getElementById('open-defend-modal-btn')?.addEventListener('click', () => {
            this.openBattleResolutionModal(provinceId, true);
        });
    }

    private openConstructionModal(provinceId: string) {
        const modal = document.getElementById('construction-modal');
        const list = document.getElementById('construction-list');
        if (!modal || !list) return;

        const prov = this.manager.provinces.get(provinceId);
        if (!prov) return;

        modal.classList.remove('hidden');
        let html = '';

        const buildings = Object.values(BUILDING_CATALOG);
        for (const b of buildings) {
            const isBuilt = prov.buildings && prov.buildings.includes(b.id);
            const canAfford = this.manager.treasuryGold >= b.cost.gold && this.manager.treasuryWood >= b.cost.wood && this.manager.treasuryStone >= b.cost.stone;

            html += `
                <div style="background: rgba(0,0,0,0.5); border: 1px solid ${isBuilt ? '#10b981' : '#854d0e'}; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; justify-content: space-between;">
                    <div>
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <strong style="color: #fbbf24; font-size: 0.95rem;">${b.name}</strong>
                            <span style="font-size: 0.7rem; color: #a1a1aa; text-transform: uppercase;">${b.category}</span>
                        </div>
                        <div style="font-size: 0.75rem; color: #facc15; margin-bottom: 6px;">
                            💰 ${b.cost.gold}g | 🌲 ${b.cost.wood}w | ⛏️ ${b.cost.stone}s
                        </div>
                        <p style="margin: 0 0 6px 0; font-size: 0.8rem; color: #e4e4e7;">${b.description}</p>
                        <div style="font-size: 0.75rem; color: #60a5fa;">⚔️ Battle: ${b.battlePerk}</div>
                    </div>
                    <div style="margin-top: 10px;">
                        ${isBuilt ? `
                            <div style="font-size: 0.75rem; color: #10b981; font-weight: bold; text-align: center;">✓ CONSTRUCTED</div>
                        ` : `
                            <button class="primary-btn construct-action-btn" data-id="${b.id}" style="width: 100%; padding: 5px; font-size: 0.8rem; background: ${canAfford ? '#d97706' : '#3f3f46'};" ${canAfford ? '' : 'disabled'}>
                                ${canAfford ? 'Construct Building' : 'Insufficient Resources'}
                            </button>
                        `}
                    </div>
                </div>
            `;
        }

        list.innerHTML = html;

        list.querySelectorAll('.construct-action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const bId = btn.getAttribute('data-id') as ProvinceBuildingType;
                if (this.manager.buildProvinceInfrastructure(provinceId, bId)) {
                    modal.classList.add('hidden');
                    this.updateTreasuryDisplay();
                    this.selectProvince(provinceId);
                    this.renderNodes();
                }
            });
        });

        document.getElementById('construction-close-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    }

    private openBattleResolutionModal(provinceId: string, isDefending: boolean) {
        const modal = document.getElementById('battle-resolution-modal');
        const content = document.getElementById('battle-resolution-content');
        if (!modal || !content) return;

        const prov = this.manager.provinces.get(provinceId);
        if (!prov) return;

        // Find primary attacking province (player's adjacent territory)
        let sourceProv = this.manager.provinces.get('p_sunstrider')!;
        for (const nId of prov.neighbors) {
            const n = this.manager.provinces.get(nId);
            if (n && n.owner === 0) { sourceProv = n; break; }
        }

        const matrix = this.manager.calculateCombatPower(sourceProv, prov, isDefending);
        const winPercent = Math.round(matrix.winChance * 100);

        modal.classList.remove('hidden');
        content.innerHTML = `
            <div style="border-bottom: 2px solid #854d0e; padding-bottom: 8px; margin-bottom: 15px; display: flex; justify-content: space-between; align-items: center;">
                <h3 style="margin: 0; color: #fbbf24; font-size: 1.5rem;">⚔️ Territory Resolution: ${escapeHtml(prov.name)}</h3>
                <button id="battle-modal-close-btn" class="icon-btn" style="padding: 2px 6px;">✕</button>
            </div>

            <!-- Combat Power Breakdown -->
            <div style="background: rgba(0,0,0,0.5); border-radius: 6px; padding: 14px; margin-bottom: 16px;">
                <div style="display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 8px;">
                    <span style="color: #60a5fa;">Imperial Vanguard Power: ${matrix.attackerPower}</span>
                    <span style="color: #f87171;">Enemy Defense Power: ${matrix.defenderPower}</span>
                </div>

                <!-- Gradient Ratio Bar -->
                <div style="height: 18px; border-radius: 9px; background: #7f1d1d; overflow: hidden; display: flex; box-shadow: inset 0 2px 6px rgba(0,0,0,0.8);">
                    <div style="width: ${winPercent}%; background: linear-gradient(90deg, #2563eb, #3b82f6); transition: width 0.4s;"></div>
                </div>

                <div style="display: flex; justify-content: space-between; margin-top: 8px; font-size: 0.85rem;">
                    <span style="color: #fbbf24; font-weight: bold;">Win Probability: ${winPercent}% (${matrix.description})</span>
                    <span style="color: #a1a1aa;">Casualty Projection: ~${Math.round(matrix.attackerLossRatio * 100)}% Losses</span>
                </div>
            </div>

            <!-- Action Resolution Buttons -->
            <div style="display: flex; gap: 14px;">
                <button id="execute-autoresolve-btn" class="secondary-btn" style="flex: 1; padding: 12px; font-weight: bold; font-size: 0.95rem; border-color: #fbbf24; color: #fbbf24;">
                    ⚡ Auto-Resolve (Instant)
                </button>
                <button id="execute-rts-battle-btn" class="primary-btn" style="flex: 1; padding: 12px; font-weight: bold; font-size: 0.95rem; background: #dc2626;">
                    ⚔️ Fight Tactical RTS Battle
                </button>
            </div>
        `;

        document.getElementById('battle-modal-close-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
        });

        document.getElementById('execute-autoresolve-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
            const res = this.manager.autoResolveInvasion(sourceProv.id, prov.id, isDefending);
            this.updateTreasuryDisplay();
            this.render();
            if (this.selectedProvinceId) this.selectProvince(this.selectedProvinceId);
            this.openChronicleModal(
                { title: res.victory ? 'A Battle Won' : 'A Battle Lost', paragraphs: [res.summary] },
                () => this.openDilemmaIfAny(),
            );
        });

        document.getElementById('execute-rts-battle-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
            this.hide();
            this.onLaunchBattleCallback(prov, isDefending);
        });
    }

    private openDilemmaModal() {
        const modal = document.getElementById('dilemma-modal');
        const content = document.getElementById('dilemma-modal-content');
        if (!modal || !content || !this.manager.activeDilemma) return;

        const d = this.manager.activeDilemma;
        modal.classList.remove('hidden');

        content.innerHTML = `
            <div style="text-align: center; margin-bottom: 16px;">
                <div style="font-size: 2.2rem; margin-bottom: 4px;">📜</div>
                <h2 style="margin: 0; color: #fbbf24; font-size: 1.6rem;">${escapeHtml(d.title)}</h2>
                <p style="color: #e4e4e7; font-size: 0.95rem; margin-top: 8px; line-height: 1.4;">${escapeHtml(d.narrative)}</p>
            </div>

            <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 18px;">
                ${d.choices.map(c => `
                    <button class="dilemma-choice-btn" data-action="${escapeHtml(c.actionId)}" style="
                        background: rgba(255,255,255,0.05); 
                        border: 1px solid #854d0e; 
                        border-radius: 6px; 
                        padding: 12px 16px; 
                        text-align: left; 
                        color: #f3f4f6; 
                        cursor: pointer; 
                        transition: all 0.2s;
                    ">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <strong style="color: #fbbf24; font-size: 1rem;">${escapeHtml(c.label)}</strong>
                            ${c.costText ? `<span style="font-size: 0.8rem; color: #f87171; font-weight: bold;">${escapeHtml(c.costText)}</span>` : ''}
                        </div>
                        <div style="font-size: 0.85rem; color: #4ade80;">➔ ${escapeHtml(c.effectText)}</div>
                    </button>
                `).join('')}
            </div>
        `;

        content.querySelectorAll('.dilemma-choice-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const actId = btn.getAttribute('data-action')!;
                const result = this.manager.resolveDilemma(actId);
                modal.classList.add('hidden');
                this.updateTreasuryDisplay();
                this.render();
                const epilogue = isFinalChoiceId(actId) ? this.manager.getEpilogue() : null;
                this.openChronicleModal(epilogue ?? { title: d.title, paragraphs: [result] });
            });
            btn.addEventListener('mouseenter', () => {
                (btn as HTMLElement).style.background = 'rgba(251, 191, 36, 0.15)';
                (btn as HTMLElement).style.borderColor = '#fbbf24';
            });
            btn.addEventListener('mouseleave', () => {
                (btn as HTMLElement).style.background = 'rgba(255,255,255,0.05)';
                (btn as HTMLElement).style.borderColor = '#854d0e';
            });
        });
    }

    private updateTreasuryDisplay() {
        const g = document.getElementById('conquest-glory-val');
        const gold = document.getElementById('conquest-gold-val');
        const wood = document.getElementById('conquest-wood-val');
        const stone = document.getElementById('conquest-stone-val');
        if (g) g.textContent = this.manager.warGlory.toString();
        if (gold) gold.textContent = this.manager.treasuryGold.toString();
        if (wood) wood.textContent = this.manager.treasuryWood.toString();
        if (stone) stone.textContent = this.manager.treasuryStone.toString();
    }

    private bindEvents() {
        document.getElementById('conquest-back-btn')?.addEventListener('click', () => {
            this.hide();
            this.onExitCallback();
        });

        document.getElementById('conquest-end-turn-btn')?.addEventListener('click', () => {
            const res = this.manager.endStrategicTurn();
            this.updateTreasuryDisplay();
            this.render();
            this.openChronicleModal(res.chronicle, () => this.openDilemmaIfAny());
        });

        document.getElementById('defend-battle-quick-btn')?.addEventListener('click', () => {
            if (this.manager.pendingCounterAttackProvinceId) {
                this.openBattleResolutionModal(this.manager.pendingCounterAttackProvinceId, true);
            }
        });

        document.getElementById('conquest-doctrines-btn')?.addEventListener('click', () => {
            this.openDoctrinesModal();
        });

        document.getElementById('conquest-army-btn')?.addEventListener('click', () => {
            this.openArmyHeroModal();
        });
    }

    private openDoctrinesModal() {
        const modal = document.getElementById('doctrines-modal');
        const container = document.getElementById('doctrines-tree-container');
        const gloryEl = document.getElementById('doctrine-modal-glory');
        if (!modal || !container) return;

        if (gloryEl) gloryEl.textContent = this.manager.warGlory.toString();
        modal.classList.remove('hidden');

        const branches = ['Logistics', 'Arcane', 'Fortification'] as const;
        let html = '';

        for (const branch of branches) {
            const branchDocs = Object.values(DOCTRINES).filter(d => d.branch === branch).sort((a, b) => a.tier - b.tier);
            html += `
                <div style="background: rgba(0,0,0,0.5); border: 1px solid #854d0e; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 12px;">
                    <h3 style="margin: 0; color: #fbbf24; text-align: center; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px;">
                        ${branch === 'Logistics' ? '🏹 Military Logistics' : (branch === 'Arcane' ? '🔮 Arcane Mastery' : '🏰 Empire Fortification')}
                    </h3>
                    <div style="display: flex; flex-direction: column; gap: 10px;">
                        ${branchDocs.map(doc => {
                            const isUnlocked = this.manager.unlockedDoctrines.has(doc.id);
                            const canUnlock = !isUnlocked && this.manager.warGlory >= doc.cost && (!doc.prerequisiteId || this.manager.unlockedDoctrines.has(doc.prerequisiteId));

                            return `
                                <div style="background: ${isUnlocked ? 'rgba(16, 185, 129, 0.15)' : 'rgba(0,0,0,0.3)'}; border: 1px solid ${isUnlocked ? '#10b981' : '#52525b'}; border-radius: 6px; padding: 10px;">
                                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                        <strong style="color: ${isUnlocked ? '#34d399' : '#f3f4f6'}; font-size: 0.95rem;">${doc.name}</strong>
                                        <span style="font-size: 0.75rem; color: #fbbf24;">⚡ ${doc.cost}</span>
                                    </div>
                                    <p style="margin: 0 0 8px 0; font-size: 0.8rem; color: #a1a1aa;">${doc.description}</p>
                                    ${isUnlocked ? `
                                        <div style="font-size: 0.75rem; color: #10b981; font-weight: bold;">✓ MASTERED</div>
                                    ` : `
                                        <button class="primary-btn unlock-doc-btn" data-id="${doc.id}" style="width: 100%; padding: 4px; font-size: 0.8rem; background: ${canUnlock ? '#d97706' : '#3f3f46'};" ${canUnlock ? '' : 'disabled'}>
                                            ${canUnlock ? 'Research Doctrine' : 'Locked (Prereq/Glory)'}
                                        </button>
                                    `}
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;

        container.querySelectorAll('.unlock-doc-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const dId = btn.getAttribute('data-id')!;
                if (this.manager.unlockDoctrine(dId)) {
                    this.updateTreasuryDisplay();
                    this.openDoctrinesModal();
                }
            });
        });

        document.getElementById('doctrines-close-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    }

    private openArmyHeroModal() {
        const modal = document.getElementById('army-hero-modal');
        const content = document.getElementById('army-hero-content');
        if (!modal || !content) return;

        modal.classList.remove('hidden');
        const hero = this.manager.heroState;

        content.innerHTML = `
            <!-- Persistent Hero Section -->
            <div style="background: rgba(0,0,0,0.5); border: 1px solid #854d0e; border-radius: 8px; padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <div>
                        <h3 style="margin: 0; color: #fbbf24; font-size: 1.3rem;">👑 ${escapeHtml(hero.heroName)} (Level ${escapeHtml(hero.level)})</h3>
                        <div style="font-size: 0.85rem; color: #a1a1aa;">XP: ${hero.xp} / ${hero.maxXp} | Unused Skill Points: ${hero.skillPoints}</div>
                    </div>
                </div>

                <div style="margin-top: 10px;">
                    <strong style="color: #fbbf24; font-size: 0.85rem;">Equipped Artifact Inventory:</strong>
                    <div style="display: flex; gap: 8px; margin-top: 6px;">
                        ${hero.inventory.map(itemId => {
                            if (!itemId) {
                                return `<div style="width: 44px; height: 44px; background: rgba(0,0,0,0.4); border: 1px dashed #52525b; border-radius: 4px; display: flex; align-items: center; justify-content: center; font-size: 0.75rem; color: #71717a;">Empty</div>`;
                            }
                            const def = ITEM_DATABASE[itemId];
                            return `
                                <div style="width: 44px; height: 44px; background: rgba(0,0,0,0.6); border: 2px solid #${def ? def.color.toString(16).padStart(6, '0') : 'fbbf24'}; border-radius: 4px; display: flex; align-items: center; justify-content: center;" title="${escapeHtml(def?.name || itemId)}">
                                    <span style="font-size: 1.1rem;">💎</span>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>

            <!-- Veteran Battalions Roster -->
            <div style="background: rgba(0,0,0,0.5); border: 1px solid #854d0e; border-radius: 8px; padding: 16px;">
                <h3 style="margin: 0 0 10px 0; color: #fbbf24; font-size: 1.1rem;">🎖️ Veteran Battalions Roster</h3>
                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto;">
                    ${this.manager.veterans.map(vet => `
                        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.05); padding: 8px 12px; border-radius: 4px;">
                            <div>
                                <strong style="color: #f3f4f6;">${escapeHtml(vet.name)}</strong>
                                <div style="font-size: 0.75rem; color: #a1a1aa;">Battles Survived: ${vet.battlesSurvived} | Total Kills: ${vet.kills}</div>
                            </div>
                            <div style="display: flex; align-items: center; gap: 4px; color: #fbbf24; font-size: 1.1rem;">
                                <span>${starRating(vet.rank)}</span>
                                <span style="font-size: 0.75rem; color: #34d399;">(+${vet.rank * 15}% HP/Dmg)</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;

        document.getElementById('army-hero-close-btn')?.addEventListener('click', () => {
            modal.classList.add('hidden');
        });
    }
}
