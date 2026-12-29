import { WorldCampaignManager, type ProvinceNode, BUILDING_CATALOG, type ProvinceBuildingType } from './WorldCampaignManager';
import { DOCTRINES } from './Doctrines';
import { CAMPAIGN_PACING, isProvinceInOpenAct, provinceTurnIncome } from './CampaignPacing';
import { actForProvince } from './story/Lore';
import { isFinalChoiceId, prologueFor } from './story/Chronicle';
import type { ChronicleEntry } from './story/Chronicle';
import { h, svgNode } from '../ui/dom';
import { MAX_DEPLOYED_RETINUE, TERRITORY_CHARTERS } from './RetinueAndCouncil';
import {
    buildBattleRetinuePreview,
    renderRetinueHeroModalContent,
    renderWarCouncilModalContent,
    type RetinueModalState,
    type WarCouncilModalState,
} from './RetinueCouncilModals';

/** Renders 0-5 stars; tolerates corrupt/negative ranks from old saves instead of throwing RangeError. */
function starRating(rank: unknown): string {
    const n = Math.max(0, Math.min(5, Math.floor(Number(rank) || 0)));
    return '★'.repeat(n);
}

function biomeIcon(prov: ProvinceNode): string {
    if (prov.isCapital) return '👑';
    if (prov.biome === 'Forest') return '🌲';
    if (prov.biome === 'Mountain') return '⛰️';
    if (prov.biome === 'Coastal') return '⚓';
    if (prov.biome === 'Volcanic') return '🌋';
    return '🛡️';
}

export class WorldCampaignUI {
    public manager: WorldCampaignManager;
    private container: HTMLElement;
    private onLaunchBattleCallback: (province: ProvinceNode, isDefending: boolean) => void;
    private onExitCallback: () => void;
    public selectedProvinceId: string | null = null;
    private retinueModalState: RetinueModalState = { activeTab: 'retinue', expandedTraitVetId: null };
    private councilModalState: WarCouncilModalState = { activeTab: 'chambers', selectedProvinceId: null };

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

    /** A page of Ysolde's chronicle. Built with safe DOM nodes: text is never parsed as HTML. */
    private openChronicleModal(entry: ChronicleEntry, onClose?: () => void) {
        const modal = document.getElementById('chronicle-modal');
        const content = document.getElementById('chronicle-modal-content');
        if (!modal || !content) { onClose?.(); return; }

        const continueBtn = h('button', {
            className: 'primary-btn',
            style: 'display: block; margin: 18px auto 0; padding: 10px 28px; font-weight: bold;',
            onClick: () => {
                modal.classList.add('hidden');
                onClose?.();
            },
        }, 'Continue');

        content.replaceChildren(
            h('h2', {
                style: 'margin: 0 0 4px; color: #fbbf24; font-size: 1.5rem; font-family: Georgia, serif; text-align: center;',
            }, entry.title),
            h('div', {
                style: 'text-align: center; color: #a1a1aa; font-size: 0.8rem; font-style: italic; margin-bottom: 16px;',
            }, 'From the chronicle of Ysolde Marrow'),
            ...entry.paragraphs.map((text) =>
                h('p', {
                    style: 'color: #e7e5e4; font-family: Georgia, serif; font-size: 1rem; line-height: 1.55; margin: 0 0 12px;',
                }, text)
            ),
            continueBtn,
        );
        modal.classList.remove('hidden');
        continueBtn.focus();
    }

    public hide() {
        this.container.classList.add('hidden');
    }

    private showCampaignNotice(message: string) {
        const viewport = document.getElementById('world-map-viewport') || this.container;
        const existing = viewport.querySelector('.campaign-inline-notice');
        if (existing) existing.remove();
        const notice = h('div', {
            className: 'campaign-inline-notice',
            style: 'position: absolute; top: 18px; left: 50%; transform: translateX(-50%); background: rgba(127, 29, 29, 0.96); border: 1px solid #f87171; color: #fef2f2; padding: 8px 16px; border-radius: 6px; font-size: 0.85rem; font-weight: 600; z-index: 120; box-shadow: 0 4px 16px rgba(0,0,0,0.6);',
        }, message);
        viewport.appendChild(notice);
        window.setTimeout(() => notice.remove(), 2600);
    }

    public render() {
        const activeOmen = this.manager.activeOmen;
        const pendingAttackId = this.manager.pendingCounterAttackProvinceId;
        const pendingProv = pendingAttackId ? this.manager.provinces.get(pendingAttackId) : undefined;

        const routesSvg = svgNode('svg', {
            id: 'conquest-routes-svg',
        }, 'position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;');

        const screen = h('div', {
            id: 'conquest-screen',
            style: 'position: absolute; inset: 0; background: radial-gradient(circle at center, #1e1b18 0%, #0d0c0a 100%); color: #f3f4f6; font-family: sans-serif; display: flex; flex-direction: column; overflow: hidden; z-index: 9999;',
        },
            // Strategic Top Bar
            h('div', {
                style: 'background: rgba(20, 18, 15, 0.95); border-bottom: 2px solid #854d0e; padding: 10px 24px; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 15px rgba(0,0,0,0.6);',
            },
                h('div', { style: 'display: flex; align-items: center; gap: 16px;' },
                    h('button', {
                        id: 'conquest-back-btn',
                        className: 'secondary-btn',
                        style: 'padding: 6px 14px; font-size: 0.85rem; border-color: #854d0e;',
                        onClick: () => {
                            this.hide();
                            this.onExitCallback();
                        },
                    }, '← Main Menu'),
                    h('div', { style: 'display: flex; flex-direction: column;' },
                        h('span', { style: 'font-size: 1.3rem; font-weight: bold; color: #fbbf24; letter-spacing: 1px;' }, 'GRAND STRATEGIC CAMPAIGN'),
                        h('span', { style: 'font-size: 0.8rem; color: #a1a1aa;' }, `Turn ${this.manager.turnNumber} | ${this.manager.playerFaction} Imperial Realm`),
                    ),
                ),

                activeOmen
                    ? h('div', {
                        style: 'display: flex; align-items: center; gap: 8px; background: rgba(147, 51, 234, 0.2); border: 1px solid #a855f7; padding: 4px 12px; border-radius: 6px; font-size: 0.8rem;',
                        title: activeOmen.description,
                    },
                        h('span', { style: 'color: #c084fc; font-weight: bold;' }, `🔮 ${activeOmen.title}`),
                        h('span', { style: 'color: #e9d5ff;' }, `(${activeOmen.durationTurns} turns)`),
                    )
                    : null,

                // Treasury & War Glory
                h('div', {
                    style: 'display: flex; align-items: center; gap: 20px; background: rgba(0,0,0,0.5); padding: 6px 18px; border-radius: 6px; border: 1px solid rgba(251, 191, 36, 0.3);',
                },
                    h('div', { style: 'display: flex; align-items: center; gap: 6px; color: #fbbf24; font-weight: bold;' },
                        h('span', null, '⚡ Glory:'),
                        h('span', { id: 'conquest-glory-val', style: 'font-size: 1.1rem;' }, this.manager.warGlory),
                    ),
                    h('div', { style: 'width: 1px; height: 18px; background: rgba(255,255,255,0.2);' }),
                    h('div', { style: 'display: flex; align-items: center; gap: 6px; color: #facc15;' },
                        h('span', null, '💰 Gold:'),
                        h('span', { id: 'conquest-gold-val' }, this.manager.treasuryGold),
                    ),
                    h('div', { style: 'display: flex; align-items: center; gap: 6px; color: #4ade80;' },
                        h('span', null, '🌲 Wood:'),
                        h('span', { id: 'conquest-wood-val' }, this.manager.treasuryWood),
                    ),
                    h('div', { style: 'display: flex; align-items: center; gap: 6px; color: #93c5fd;' },
                        h('span', null, '⛏️ Stone:'),
                        h('span', { id: 'conquest-stone-val' }, this.manager.treasuryStone),
                    ),
                ),

                // Strategic Actions
                h('div', { style: 'display: flex; align-items: center; gap: 10px;' },
                    h('button', {
                        id: 'conquest-council-btn',
                        className: 'secondary-btn',
                        style: 'padding: 7px 14px; font-size: 0.88rem; border-color: #b45309; color: #fde68a; white-space: nowrap;',
                        onClick: () => this.openWarCouncilModal('chambers'),
                    }, `War Council (${this.manager.councilUpgrades.size}/9)`),
                    h('button', {
                        id: 'conquest-doctrines-btn',
                        className: 'primary-btn',
                        style: 'background: #d97706; padding: 7px 14px; font-weight: bold; font-size: 0.88rem; white-space: nowrap;',
                        onClick: () => this.openDoctrinesModal(),
                    }, 'Doctrines'),
                    h('button', {
                        id: 'conquest-army-btn',
                        className: 'secondary-btn',
                        style: 'padding: 7px 14px; font-size: 0.88rem; white-space: nowrap;',
                        onClick: () => this.openArmyHeroModal(),
                    }, `Retinue & Hero (${this.manager.getDeployedVeterans().length}/${MAX_DEPLOYED_RETINUE})`),
                    h('button', {
                        id: 'conquest-end-turn-btn',
                        className: 'primary-btn',
                        style: 'background: #2563eb; padding: 7px 18px; font-weight: bold; font-size: 0.88rem; white-space: nowrap;',
                        onClick: () => {
                            const res = this.manager.endStrategicTurn();
                            this.updateTreasuryDisplay();
                            this.render();
                            this.openChronicleModal(res.chronicle, () => this.openDilemmaIfAny());
                        },
                    }, 'End Turn'),
                ),
            ),

            // Interactive Map Viewport
            h('div', {
                id: 'world-map-viewport',
                style: 'position: relative; flex: 1; overflow: hidden; background: radial-gradient(circle at center, #272018 0%, #151310 100%);',
            },
                routesSvg,
                h('div', { id: 'conquest-nodes-container', style: 'position: absolute; inset: 0;' }),
                h('div', {
                    id: 'province-detail-drawer',
                    className: 'hidden',
                    style: 'position: absolute; bottom: 20px; right: 20px; width: 380px; background: rgba(20, 18, 15, 0.96); border: 2px solid #854d0e; border-radius: 8px; padding: 18px; box-shadow: 0 8px 30px rgba(0,0,0,0.8); z-index: 100;',
                }),
                pendingAttackId
                    ? h('div', {
                        style: 'position: absolute; top: 20px; left: 50%; transform: translateX(-50%); background: #ef4444; color: #fff; padding: 10px 24px; border-radius: 6px; font-weight: bold; box-shadow: 0 4px 20px rgba(239, 68, 68, 0.6); display: flex; align-items: center; gap: 12px; animation: pulse 1.5s infinite; z-index: 50;',
                    },
                        h('span', null, `⚠️ INCOMING ENEMY ASSAULT ON ${(pendingProv?.name ?? '').toUpperCase()}!`),
                        h('button', {
                            id: 'defend-battle-quick-btn',
                            className: 'primary-btn',
                            style: 'background: #991b1b; padding: 4px 12px; font-size: 0.85rem;',
                            onClick: () => {
                                if (this.manager.pendingCounterAttackProvinceId) {
                                    this.openBattleResolutionModal(this.manager.pendingCounterAttackProvinceId, true);
                                }
                            },
                        }, 'Defend Province'),
                    )
                    : null,
            ),

            // Strategic Turn Dilemma Modal
            h('div', { id: 'dilemma-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 650px; width: 90%; padding: 25px; text-align: left; background: #181512; border: 2px solid #fbbf24;',
                }, h('div', { id: 'dilemma-modal-content' })),
            ),

            // Chronicle Modal
            h('div', { id: 'chronicle-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 620px; width: 90%; padding: 28px; text-align: left; background: #14110e; border: 2px solid #a16207;',
                }, h('div', { id: 'chronicle-modal-content' })),
            ),

            // Battle Resolution Modal
            h('div', { id: 'battle-resolution-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 680px; width: 90%; padding: 25px; text-align: left; background: #181512; border: 2px solid #854d0e;',
                }, h('div', { id: 'battle-resolution-content' })),
            ),

            // Building Construction Picker Modal
            h('div', { id: 'construction-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 780px; width: 92%; padding: 25px; text-align: left; background: #181512; border: 2px solid #854d0e;',
                },
                    h('div', {
                        style: 'display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #854d0e; padding-bottom: 8px; margin-bottom: 15px;',
                    },
                        h('h3', { style: 'margin: 0; color: #fbbf24; font-size: 1.4rem;' }, 'Construct Provincial Infrastructure'),
                        h('button', {
                            id: 'construction-close-btn',
                            className: 'icon-btn',
                            style: 'padding: 4px 8px;',
                            onClick: () => document.getElementById('construction-modal')?.classList.add('hidden'),
                        }, '✕'),
                    ),
                    h('div', {
                        id: 'construction-list',
                        style: 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; max-height: 440px; overflow-y: auto;',
                    }),
                ),
            ),

            // War Doctrines Modal Overlay
            h('div', { id: 'doctrines-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 800px; width: 92%; padding: 25px; text-align: left;',
                },
                    h('div', {
                        style: 'display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #854d0e; padding-bottom: 10px; margin-bottom: 18px;',
                    },
                        h('div', null,
                            h('h2', { style: 'margin: 0; color: #fbbf24; font-size: 1.8rem;' }, 'Strategic War Doctrines'),
                            h('div', { style: 'font-size: 0.85rem; color: #a1a1aa;' }, 'Spend War Glory to research empire-wide military, arcane, and fortification doctrines.'),
                        ),
                        h('div', { style: 'display: flex; align-items: center; gap: 15px;' },
                            h('span', { style: 'color: #fbbf24; font-weight: bold;' },
                                'Available Glory: ⚡ ',
                                h('span', { id: 'doctrine-modal-glory' }, this.manager.warGlory),
                            ),
                            h('button', {
                                id: 'doctrines-close-btn',
                                className: 'icon-btn',
                                style: 'padding: 4px 8px;',
                                onClick: () => document.getElementById('doctrines-modal')?.classList.add('hidden'),
                            }, '✕'),
                        ),
                    ),
                    h('div', {
                        id: 'doctrines-tree-container',
                        style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; max-height: 480px; overflow-y: auto;',
                    }),
                ),
            ),

            // Persistent Veteran Retinue & Hero Command Modal Overlay
            h('div', { id: 'army-hero-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 860px; width: 92%; padding: 24px; text-align: left; background: #141210; border: 1px solid rgba(217, 119, 6, 0.55);',
                },
                    h('div', {
                        style: 'display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid rgba(251, 191, 36, 0.25);',
                    },
                        h('div', null,
                            h('h2', { style: 'margin: 0; color: #fbbf24; font-size: 1.45rem;' }, 'Persistent Veteran Retinue & Commander'),
                            h('div', { style: 'font-size: 0.8rem; color: #94a3b8; margin-top: 2px;' }, 'Assign active retinue squads, promote veterans, and grant battle honors carried across battles.'),
                        ),
                        h('button', {
                            id: 'army-hero-close-btn',
                            className: 'icon-btn',
                            style: 'padding: 4px 10px;',
                            onClick: () => document.getElementById('army-hero-modal')?.classList.add('hidden'),
                        }, '✕'),
                    ),
                    h('div', {
                        id: 'army-hero-content',
                        style: 'display: flex; flex-direction: column; gap: 14px; max-height: 72vh; overflow-y: auto;',
                    }),
                ),
            ),

            // Dynasty War Council & Territory Charters Modal Overlay
            h('div', { id: 'war-council-modal', className: 'overlay hidden' },
                h('div', {
                    className: 'menu-content',
                    style: 'max-width: 920px; width: 94%; padding: 24px; text-align: left; background: #141210; border: 1px solid rgba(217, 119, 6, 0.55);',
                },
                    h('div', {
                        style: 'display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid rgba(251, 191, 36, 0.25);',
                    },
                        h('div', null,
                            h('h2', { style: 'margin: 0; color: #fbbf24; font-size: 1.45rem;' }, 'Dynasty War Council & Territory Charters'),
                            h('div', { style: 'font-size: 0.8rem; color: #94a3b8; margin-top: 2px;' }, 'Enact empire-wide council decrees and regional province charters to empower your campaigns.'),
                        ),
                        h('button', {
                            id: 'war-council-close-btn',
                            className: 'icon-btn',
                            style: 'padding: 4px 10px;',
                            onClick: () => document.getElementById('war-council-modal')?.classList.add('hidden'),
                        }, '✕'),
                    ),
                    h('div', {
                        id: 'war-council-content',
                        style: 'display: flex; flex-direction: column; gap: 14px; max-height: 74vh; overflow-y: auto;',
                    }),
                ),
            ),
        );

        this.container.replaceChildren(screen);
        this.renderRoutes();
        this.renderNodes();
    }

    private renderRoutes() {
        const svg = document.getElementById('conquest-routes-svg');
        if (!svg) return;

        const lines: SVGElement[] = [];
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

                lines.push(svgNode('line', {
                    x1: prov.x,
                    y1: prov.y,
                    x2: neighbor.x,
                    y2: neighbor.y,
                    stroke: strokeColor,
                    'stroke-width': isPlayerFrontier ? 3 : 2,
                    'stroke-dasharray': strokeDash,
                    opacity: 0.6,
                }));
            }
        }
        svg.replaceChildren(...lines);
    }

    private renderNodes() {
        const container = document.getElementById('conquest-nodes-container');
        if (!container) return;

        const nodes: HTMLElement[] = [];
        for (const prov of this.manager.provinces.values()) {
            const isPlayer = prov.owner === 0;
            const canInvade = !isPlayer && this.manager.canInvade(prov.id);
            const isTargeted = this.manager.pendingCounterAttackProvinceId === prov.id;
            const borderColor = isPlayer ? '#3b82f6' : (canInvade ? '#fbbf24' : '#ef4444');
            const totalGarrison = prov.garrison.reduce((sum, g) => sum + g.count, 0);
            const buildingsCount = prov.buildings ? prov.buildings.length : 0;

            const node = h('div', {
                className: 'province-node',
                attrs: { 'data-id': prov.id },
                style: [
                    'position: absolute',
                    `left: ${prov.x - 32}px`,
                    `top: ${prov.y - 32}px`,
                    'width: 64px',
                    'height: 64px',
                    'border-radius: 50%',
                    `background: ${isPlayer ? 'radial-gradient(circle, #1e3a8a 0%, #172554 100%)' : 'radial-gradient(circle, #7f1d1d 0%, #450a0a 100%)'}`,
                    `border: 3px solid ${borderColor}`,
                    `box-shadow: 0 0 15px ${borderColor}88`,
                    'display: flex',
                    'flex-direction: column',
                    'align-items: center',
                    'justify-content: center',
                    'cursor: pointer',
                    'transition: transform 0.2s, box-shadow 0.2s',
                    'user-select: none',
                    isTargeted ? 'animation: pulse 1s infinite' : '',
                ].filter(Boolean).join('; ') + ';',
                onClick: () => this.selectProvince(prov.id),
            },
                h('div', { style: 'font-size: 1.1rem;' }, biomeIcon(prov)),
                h('div', { style: 'display: flex; gap: 4px; margin-top: 2px;' },
                    h('span', {
                        style: 'font-size: 0.65rem; font-weight: bold; color: #fff; background: rgba(0,0,0,0.6); padding: 1px 4px; border-radius: 3px;',
                    }, `⚔️ ${totalGarrison}`),
                    buildingsCount > 0
                        ? h('span', {
                            style: 'font-size: 0.65rem; color: #facc15; background: rgba(0,0,0,0.6); padding: 1px 4px; border-radius: 3px;',
                        }, `🏛️ ${buildingsCount}`)
                        : null,
                ),
                h('div', {
                    style: 'position: absolute; bottom: -18px; font-size: 0.7rem; font-weight: bold; color: #f3f4f6; text-shadow: 1px 1px 3px #000; white-space: nowrap;',
                }, prov.name),
                isPlayer && prov.councilCharter && TERRITORY_CHARTERS[prov.councilCharter]
                    ? h('div', {
                        style: 'position: absolute; bottom: -31px; font-size: 0.62rem; font-weight: 700; color: #fbbf24; text-shadow: 1px 1px 3px #000; white-space: nowrap;',
                    }, TERRITORY_CHARTERS[prov.councilCharter].shortTag)
                    : null,
            );
            node.addEventListener('mouseenter', () => { node.style.transform = 'scale(1.15)'; });
            node.addEventListener('mouseleave', () => { node.style.transform = 'scale(1.0)'; });
            nodes.push(node);
        }
        container.replaceChildren(...nodes);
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
            ? `🔒 Act ${provinceAct.number} - ${provinceAct.title}: opens from turn ${CAMPAIGN_PACING.actOpensAtTurn[provinceAct.number]} once the current act is won`
            : '🔒 Must capture an adjacent border territory first';

        const actionNode = canInvade
            ? h('button', {
                id: 'open-battle-modal-btn',
                className: 'primary-btn',
                style: 'width: 100%; padding: 8px; font-weight: bold; background: #dc2626;',
                onClick: () => this.openBattleResolutionModal(provinceId, false),
            }, '⚔️ Contest Province (Battle / Auto-Resolve)')
            : isDefending
                ? h('button', {
                    id: 'open-defend-modal-btn',
                    className: 'primary-btn',
                    style: 'width: 100%; padding: 8px; font-weight: bold; background: #ea580c;',
                    onClick: () => this.openBattleResolutionModal(provinceId, true),
                }, '🛡️ Defend Province (Battle / Auto-Resolve)')
                : isPlayer
                    ? h('div', { style: 'text-align: center; font-size: 0.8rem; color: #4ade80; padding: 4px;' }, '✓ Fortified Province Under Imperial Rule')
                    : h('div', { style: 'text-align: center; font-size: 0.8rem; color: #ef4444; padding: 4px;' }, lockedText);

        drawer.classList.remove('hidden');
        const drawerNodes: Node[] = [
            h('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;' },
                h('div', null,
                    h('h3', { style: `margin: 0; color: ${isPlayer ? '#60a5fa' : '#f87171'}; font-size: 1.2rem;` }, prov.name),
                    h('div', { style: 'font-size: 0.8rem; color: #a1a1aa;' }, `Biome: ${prov.biome} | Control: ${isPlayer ? 'Friendly Territory' : 'Enemy Controlled'}`),
                ),
                h('button', {
                    id: 'drawer-close-btn',
                    className: 'icon-btn',
                    style: 'padding: 2px 6px;',
                    onClick: () => drawer.classList.add('hidden'),
                }, '✕'),
            ),
        ];
        if (prov.landmark) {
            drawerNodes.push(
                h('div', {
                    style: 'background: rgba(251, 191, 36, 0.1); border-left: 3px solid #fbbf24; padding: 6px 10px; border-radius: 0 4px 4px 0; margin-bottom: 10px; font-size: 0.8rem;',
                },
                    h('strong', { style: 'color: #fbbf24;' }, `🏛️ ${prov.landmark.name}: `),
                    prov.landmark.description,
                )
            );
        }
        drawerNodes.push(
            h('div', {
                style: 'display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; background: rgba(0,0,0,0.4); padding: 6px 10px; border-radius: 4px; margin-bottom: 10px; font-size: 0.8rem;',
            },
                h('span', { style: 'color: #facc15;' }, `💰 +${turnIncome.gold}`),
                h('span', { style: 'color: #4ade80;' }, `🌲 +${turnIncome.wood}`),
                h('span', { style: 'color: #93c5fd;' }, `⛏️ +${turnIncome.stone}`),
                h('span', { style: 'color: #fbbf24;' }, `⚡ +${turnIncome.glory}`),
                pacifying ? h('span', { style: 'color: #f87171;' }, `⏳ Pacifying: no tribute for ${prov.unrestTurns} turn(s)`) : null,
            ),

            // 3-Slot Modular Province Infrastructure
            h('div', {
                style: 'margin-bottom: 12px; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; padding: 8px;',
            },
                h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;' },
                    h('span', { style: 'font-size: 0.8rem; font-weight: bold; color: #fbbf24;' }, `🏛️ Infrastructure (${buildings.length}/3 Slots)`),
                    isPlayer && buildings.length < 3
                        ? h('button', {
                            id: 'open-construct-modal-btn',
                            className: 'secondary-btn',
                            style: 'padding: 2px 8px; font-size: 0.75rem;',
                            onClick: () => this.openConstructionModal(provinceId),
                        }, '+ Build')
                        : null,
                ),
                h('div', { style: 'display: flex; flex-direction: column; gap: 4px;' },
                    buildings.length === 0
                        ? h('div', { style: 'font-size: 0.75rem; color: #71717a; font-style: italic;' }, 'No infrastructure constructed in this province.')
                        : null,
                    ...buildings.map((b, idx) => {
                        const def = BUILDING_CATALOG[b];
                        return h('div', {
                            style: 'display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.05); padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;',
                        },
                            h('div', null,
                                h('strong', { style: 'color: #f3f4f6;' }, def?.name || b),
                                h('div', { style: 'font-size: 0.7rem; color: #a1a1aa;' }, def?.description || ''),
                            ),
                            isPlayer
                                ? h('button', {
                                    className: 'demolish-bld-btn',
                                    attrs: { 'data-slot': String(idx) },
                                    style: 'background: none; border: none; color: #ef4444; cursor: pointer; font-size: 0.8rem;',
                                    title: 'Demolish (50% Refund)',
                                    onClick: () => {
                                        if (this.manager.demolishProvinceBuilding(provinceId, idx)) {
                                            this.updateTreasuryDisplay();
                                            this.selectProvince(provinceId);
                                            this.renderNodes();
                                        }
                                    },
                                }, '❌')
                                : null,
                        );
                    }),
                ),
            ),
        );

        if (isPlayer) {
            drawerNodes.push(
                h('div', {
                    style: 'margin-bottom: 12px; background: rgba(15, 23, 42, 0.55); border: 1px solid rgba(251, 191, 36, 0.22); border-radius: 6px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px;',
                },
                    h('div', { style: 'min-width: 0;' },
                        h('div', { style: 'font-size: 0.78rem; font-weight: 700; color: #fbbf24;' },
                            prov.councilCharter && TERRITORY_CHARTERS[prov.councilCharter]
                                ? `Charter: ${TERRITORY_CHARTERS[prov.councilCharter].name}`
                                : 'Territory Charter: None',
                        ),
                        h('div', { style: 'font-size: 0.7rem; color: #94a3b8; margin-top: 2px;' },
                            prov.councilCharter && TERRITORY_CHARTERS[prov.councilCharter]
                                ? TERRITORY_CHARTERS[prov.councilCharter].summary
                                : 'Enact a War Council charter for regional tribute and battle perks.',
                        ),
                    ),
                    h('button', {
                        attrs: { type: 'button', 'data-open-province-charter': provinceId },
                        className: 'secondary-btn',
                        style: 'padding: 4px 8px; font-size: 0.74rem; white-space: nowrap; flex-shrink: 0;',
                        onClick: () => this.openWarCouncilModal('charters', provinceId),
                    }, prov.councilCharter ? 'Change' : 'Enact'),
                ),
            );
        }

        drawerNodes.push(
            // Garrison Section
            h('div', { style: 'margin-bottom: 12px;' },
                h('div', { style: 'display: flex; justify-content: space-between; font-size: 0.85rem; font-weight: bold; margin-bottom: 4px;' },
                    h('span', null, `Defending Garrison (${totalGarrison} Troops)`),
                    isPlayer
                        ? h('button', {
                            id: 'draft-garrison-btn',
                            className: 'secondary-btn',
                            style: 'padding: 2px 8px; font-size: 0.75rem;',
                            onClick: () => {
                                const drafted = this.manager.recruitGarrison(provinceId, 0, 100, 50);
                                if (drafted) {
                                    this.updateTreasuryDisplay();
                                    this.selectProvince(provinceId);
                                    this.renderNodes();
                                } else {
                                    this.showCampaignNotice('Insufficient treasury Gold (100) or Wood (50) to draft garrison.');
                                }
                            },
                        }, '+ Draft (100g, 50w)')
                        : null,
                ),
                h('div', { style: 'display: flex; flex-direction: column; gap: 4px; max-height: 80px; overflow-y: auto;' },
                    ...prov.garrison.map((g) =>
                        h('div', {
                            style: 'display: flex; justify-content: space-between; background: rgba(255,255,255,0.05); padding: 3px 8px; border-radius: 4px; font-size: 0.75rem;',
                        },
                            h('span', null, `${g.count}x Battalion (Type ${g.unitType})`),
                            h('span', { style: 'color: #fbbf24;' }, starRating(g.rank)),
                        )
                    ),
                ),
            ),

            h('div', null, actionNode),
        );
        drawer.replaceChildren(...drawerNodes);
    }

    private openConstructionModal(provinceId: string) {
        const modal = document.getElementById('construction-modal');
        const list = document.getElementById('construction-list');
        if (!modal || !list) return;

        const prov = this.manager.provinces.get(provinceId);
        if (!prov) return;

        modal.classList.remove('hidden');
        const cards = Object.values(BUILDING_CATALOG).map((b) => {
            const isBuilt = Boolean(prov.buildings && prov.buildings.includes(b.id));
            const canAfford =
                this.manager.treasuryGold >= b.cost.gold &&
                this.manager.treasuryWood >= b.cost.wood &&
                this.manager.treasuryStone >= b.cost.stone;

            return h('div', {
                style: `background: rgba(0,0,0,0.5); border: 1px solid ${isBuilt ? '#10b981' : '#854d0e'}; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; justify-content: space-between;`,
            },
                h('div', null,
                    h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;' },
                        h('strong', { style: 'color: #fbbf24; font-size: 0.95rem;' }, b.name),
                        h('span', { style: 'font-size: 0.7rem; color: #a1a1aa; text-transform: uppercase;' }, b.category),
                    ),
                    h('div', { style: 'font-size: 0.75rem; color: #facc15; margin-bottom: 6px;' }, `💰 ${b.cost.gold}g | 🌲 ${b.cost.wood}w | ⛏️ ${b.cost.stone}s`),
                    h('p', { style: 'margin: 0 0 6px 0; font-size: 0.8rem; color: #e4e4e7;' }, b.description),
                    h('div', { style: 'font-size: 0.75rem; color: #60a5fa;' }, `⚔️ Battle: ${b.battlePerk}`),
                ),
                h('div', { style: 'margin-top: 10px;' },
                    isBuilt
                        ? h('div', { style: 'font-size: 0.75rem; color: #10b981; font-weight: bold; text-align: center;' }, '✓ CONSTRUCTED')
                        : h('button', {
                            className: 'primary-btn construct-action-btn',
                            attrs: { 'data-id': b.id },
                            disabled: !canAfford,
                            style: `width: 100%; padding: 5px; font-size: 0.8rem; background: ${canAfford ? '#d97706' : '#3f3f46'};`,
                            onClick: () => {
                                if (this.manager.buildProvinceInfrastructure(provinceId, b.id as ProvinceBuildingType)) {
                                    modal.classList.add('hidden');
                                    this.updateTreasuryDisplay();
                                    this.selectProvince(provinceId);
                                    this.renderNodes();
                                }
                            },
                        }, canAfford ? 'Construct Building' : 'Insufficient Resources'),
                ),
            );
        });

        list.replaceChildren(...cards);
    }

    private openBattleResolutionModal(provinceId: string, isDefending: boolean) {
        const modal = document.getElementById('battle-resolution-modal');
        const content = document.getElementById('battle-resolution-content');
        if (!modal || !content) return;

        const prov = this.manager.provinces.get(provinceId);
        if (!prov) return;

        let sourceProv = this.manager.provinces.get('p_sunstrider')!;
        for (const nId of prov.neighbors) {
            const n = this.manager.provinces.get(nId);
            if (n && n.owner === 0) { sourceProv = n; break; }
        }

        const matrix = this.manager.calculateCombatPower(sourceProv, prov, isDefending);
        const winPercent = Math.round(matrix.winChance * 100);

        modal.classList.remove('hidden');
        content.replaceChildren(
            h('div', {
                style: 'border-bottom: 2px solid #854d0e; padding-bottom: 8px; margin-bottom: 15px; display: flex; justify-content: space-between; align-items: center;',
            },
                h('h3', { style: 'margin: 0; color: #fbbf24; font-size: 1.5rem;' }, `⚔️ Territory Resolution: ${prov.name}`),
                h('button', {
                    id: 'battle-modal-close-btn',
                    className: 'icon-btn',
                    style: 'padding: 2px 6px;',
                    onClick: () => modal.classList.add('hidden'),
                }, '✕'),
            ),

            h('div', { style: 'background: rgba(0,0,0,0.5); border-radius: 6px; padding: 14px; margin-bottom: 16px;' },
                h('div', { style: 'display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 8px;' },
                    h('span', { style: 'color: #60a5fa;' }, `Imperial Vanguard Power: ${matrix.attackerPower}`),
                    h('span', { style: 'color: #f87171;' }, `Enemy Defense Power: ${matrix.defenderPower}`),
                ),
                h('div', {
                    style: 'height: 18px; border-radius: 9px; background: #7f1d1d; overflow: hidden; display: flex; box-shadow: inset 0 2px 6px rgba(0,0,0,0.8);',
                },
                    h('div', { style: `width: ${winPercent}%; background: linear-gradient(90deg, #2563eb, #3b82f6); transition: width 0.4s;` }),
                ),
                h('div', { style: 'display: flex; justify-content: space-between; margin-top: 8px; font-size: 0.85rem;' },
                    h('span', { style: 'color: #fbbf24; font-weight: bold;' }, `Win Probability: ${winPercent}% (${matrix.description})`),
                    h('span', { style: 'color: #a1a1aa;' }, `Casualty Projection: ~${Math.round(matrix.attackerLossRatio * 100)}% Losses`),
                ),
            ),

            buildBattleRetinuePreview(this.manager, prov),

            h('div', { style: 'display: flex; gap: 14px;' },
                h('button', {
                    id: 'execute-autoresolve-btn',
                    className: 'secondary-btn',
                    style: 'flex: 1; padding: 12px; font-weight: bold; font-size: 0.95rem; border-color: #fbbf24; color: #fbbf24;',
                    onClick: () => {
                        modal.classList.add('hidden');
                        const res = this.manager.autoResolveInvasion(sourceProv.id, prov.id, isDefending);
                        this.updateTreasuryDisplay();
                        this.render();
                        if (this.selectedProvinceId) this.selectProvince(this.selectedProvinceId);
                        this.openChronicleModal(
                            { title: res.victory ? 'A Battle Won' : 'A Battle Lost', paragraphs: [res.summary] },
                            () => this.openDilemmaIfAny(),
                        );
                    },
                }, '⚡ Auto-Resolve (Instant)'),
                h('button', {
                    id: 'execute-rts-battle-btn',
                    className: 'primary-btn',
                    style: 'flex: 1; padding: 12px; font-weight: bold; font-size: 0.95rem; background: #dc2626;',
                    onClick: () => {
                        modal.classList.add('hidden');
                        this.hide();
                        this.onLaunchBattleCallback(prov, isDefending);
                    },
                }, '⚔️ Fight Tactical RTS Battle'),
            ),
        );
    }

    private openDilemmaModal() {
        const modal = document.getElementById('dilemma-modal');
        const content = document.getElementById('dilemma-modal-content');
        if (!modal || !content || !this.manager.activeDilemma) return;

        const d = this.manager.activeDilemma;
        modal.classList.remove('hidden');

        const choiceButtons = d.choices.map((c) => {
            const btn = h('button', {
                className: 'dilemma-choice-btn',
                attrs: { 'data-action': c.actionId },
                style: 'background: rgba(255,255,255,0.05); border: 1px solid #854d0e; border-radius: 6px; padding: 12px 16px; text-align: left; color: #f3f4f6; cursor: pointer; transition: all 0.2s;',
                onClick: () => {
                    const result = this.manager.resolveDilemma(c.actionId);
                    modal.classList.add('hidden');
                    this.updateTreasuryDisplay();
                    this.render();
                    const epilogue = isFinalChoiceId(c.actionId) ? this.manager.getEpilogue() : null;
                    this.openChronicleModal(epilogue ?? { title: d.title, paragraphs: [result] });
                },
            },
                h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;' },
                    h('strong', { style: 'color: #fbbf24; font-size: 1rem;' }, c.label),
                    c.costText ? h('span', { style: 'font-size: 0.8rem; color: #f87171; font-weight: bold;' }, c.costText) : null,
                ),
                h('div', { style: 'font-size: 0.85rem; color: #4ade80;' }, `➔ ${c.effectText}`),
            );
            btn.addEventListener('mouseenter', () => {
                btn.style.background = 'rgba(251, 191, 36, 0.15)';
                btn.style.borderColor = '#fbbf24';
            });
            btn.addEventListener('mouseleave', () => {
                btn.style.background = 'rgba(255,255,255,0.05)';
                btn.style.borderColor = '#854d0e';
            });
            return btn;
        });

        content.replaceChildren(
            h('div', { style: 'text-align: center; margin-bottom: 16px;' },
                h('div', { style: 'font-size: 2.2rem; margin-bottom: 4px;' }, '📜'),
                h('h2', { style: 'margin: 0; color: #fbbf24; font-size: 1.6rem;' }, d.title),
                h('p', { style: 'color: #e4e4e7; font-size: 0.95rem; margin-top: 8px; line-height: 1.4;' }, d.narrative),
            ),
            h('div', { style: 'display: flex; flex-direction: column; gap: 10px; margin-top: 18px;' }, ...choiceButtons),
        );
    }

    private updateTreasuryDisplay() {
        const g = document.getElementById('conquest-glory-val');
        const gold = document.getElementById('conquest-gold-val');
        const wood = document.getElementById('conquest-wood-val');
        const stone = document.getElementById('conquest-stone-val');
        const armyBtn = document.getElementById('conquest-army-btn');
        const councilBtn = document.getElementById('conquest-council-btn');
        if (g) g.textContent = this.manager.warGlory.toString();
        if (gold) gold.textContent = this.manager.treasuryGold.toString();
        if (wood) wood.textContent = this.manager.treasuryWood.toString();
        if (stone) stone.textContent = this.manager.treasuryStone.toString();
        if (armyBtn) armyBtn.textContent = `Retinue & Hero (${this.manager.getDeployedVeterans().length}/${MAX_DEPLOYED_RETINUE})`;
        if (councilBtn) councilBtn.textContent = `War Council (${this.manager.councilUpgrades.size}/9)`;
    }

    private openDoctrinesModal() {
        const modal = document.getElementById('doctrines-modal');
        const container = document.getElementById('doctrines-tree-container');
        const gloryEl = document.getElementById('doctrine-modal-glory');
        if (!modal || !container) return;

        if (gloryEl) gloryEl.textContent = this.manager.warGlory.toString();
        modal.classList.remove('hidden');

        const branches = ['Logistics', 'Arcane', 'Fortification'] as const;
        const columns = branches.map((branch) => {
            const branchDocs = Object.values(DOCTRINES)
                .filter((d) => d.branch === branch)
                .sort((a, b) => a.tier - b.tier);

            const heading = branch === 'Logistics'
                ? '🏹 Military Logistics'
                : branch === 'Arcane'
                    ? '🔮 Arcane Mastery'
                    : '🏰 Empire Fortification';

            return h('div', {
                style: 'background: rgba(0,0,0,0.5); border: 1px solid #854d0e; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 12px;',
            },
                h('h3', {
                    style: 'margin: 0; color: #fbbf24; text-align: center; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 6px;',
                }, heading),
                h('div', { style: 'display: flex; flex-direction: column; gap: 10px;' },
                    ...branchDocs.map((doc) => {
                        const isUnlocked = this.manager.unlockedDoctrines.has(doc.id);
                        const canUnlock = !isUnlocked &&
                            this.manager.warGlory >= doc.cost &&
                            (!doc.prerequisiteId || this.manager.unlockedDoctrines.has(doc.prerequisiteId));

                        return h('div', {
                            style: `background: ${isUnlocked ? 'rgba(16, 185, 129, 0.15)' : 'rgba(0,0,0,0.3)'}; border: 1px solid ${isUnlocked ? '#10b981' : '#52525b'}; border-radius: 6px; padding: 10px;`,
                        },
                            h('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;' },
                                h('strong', { style: `color: ${isUnlocked ? '#34d399' : '#f3f4f6'}; font-size: 0.95rem;` }, doc.name),
                                h('span', { style: 'font-size: 0.75rem; color: #fbbf24;' }, `⚡ ${doc.cost}`),
                            ),
                            h('p', { style: 'margin: 0 0 8px 0; font-size: 0.8rem; color: #a1a1aa;' }, doc.description),
                            isUnlocked
                                ? h('div', { style: 'font-size: 0.75rem; color: #10b981; font-weight: bold;' }, '✓ MASTERED')
                                : h('button', {
                                    className: 'primary-btn unlock-doc-btn',
                                    attrs: { 'data-id': doc.id },
                                    disabled: !canUnlock,
                                    style: `width: 100%; padding: 4px; font-size: 0.8rem; background: ${canUnlock ? '#d97706' : '#3f3f46'};`,
                                    onClick: () => {
                                        if (this.manager.unlockDoctrine(doc.id)) {
                                            this.updateTreasuryDisplay();
                                            this.openDoctrinesModal();
                                        }
                                    },
                                }, canUnlock ? 'Research Doctrine' : 'Locked (Prereq/Glory)'),
                        );
                    }),
                ),
            );
        });

        container.replaceChildren(...columns);
    }

    private openArmyHeroModal() {
        const modal = document.getElementById('army-hero-modal');
        const content = document.getElementById('army-hero-content');
        if (!modal || !content) return;

        modal.classList.remove('hidden');
        renderRetinueHeroModalContent(content, this.manager, this.retinueModalState, {
            onStateChanged: () => {
                this.updateTreasuryDisplay();
                this.renderNodes();
                if (this.selectedProvinceId) this.selectProvince(this.selectedProvinceId);
            },
            onNotice: (msg) => this.showCampaignNotice(msg),
        });
    }

    private openWarCouncilModal(initialTab?: 'chambers' | 'charters', provinceId?: string) {
        const modal = document.getElementById('war-council-modal');
        const content = document.getElementById('war-council-content');
        if (!modal || !content) return;

        if (initialTab) this.councilModalState.activeTab = initialTab;
        if (provinceId) this.councilModalState.selectedProvinceId = provinceId;
        modal.classList.remove('hidden');
        renderWarCouncilModalContent(content, this.manager, this.councilModalState, {
            onStateChanged: () => {
                this.updateTreasuryDisplay();
                this.renderNodes();
                if (this.selectedProvinceId) this.selectProvince(this.selectedProvinceId);
            },
            onNotice: (msg) => this.showCampaignNotice(msg),
        });
    }
}
