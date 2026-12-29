/**
 * High-craft interactive UI views for the World Campaign's
 * Persistent Veteran Retinue & Hero Command and Dynasty War Council.
 * Built exclusively with safe DOM helpers (zero innerHTML sinks).
 */
import { h } from '../ui/dom';
import { ITEM_DATABASE } from '../items/ItemDatabase';
import type { WorldCampaignManager, ProvinceNode, VeteranUnit } from './WorldCampaignManager';
import {
    MAX_DEPLOYED_RETINUE,
    MAX_RETINUE_ROSTER,
    RECRUITABLE_RETINUE,
    TERRITORY_CHARTERS,
    VETERAN_TRAITS,
    WAR_COUNCIL_UPGRADES,
    getVeteranCombatRating,
    getVeteranPromotionCost,
    getVeteranStatBonuses,
    getVeteranUnitLabel,
    type CouncilChamber,
    type TerritoryCharterId,
    type VeteranTraitId,
} from './RetinueAndCouncil';

function stars(rank: number): string {
    const n = Math.max(0, Math.min(3, Math.floor(Number(rank) || 0)));
    return '★'.repeat(n) + '☆'.repeat(3 - n);
}

export interface RetinueModalCallbacks {
    onStateChanged: () => void;
    onNotice: (msg: string) => void;
}

export interface RetinueModalState {
    activeTab: 'retinue' | 'hero';
    expandedTraitVetId: string | null;
}

/**
 * Renders the interactive Persistent Veteran Retinue & Hero Command panel.
 */
export function renderRetinueHeroModalContent(
    host: HTMLElement,
    manager: WorldCampaignManager,
    state: RetinueModalState,
    cb: RetinueModalCallbacks,
): void {
    const council = manager.getCouncilSummary();
    const hasDrill = manager.unlockedDoctrines.has('log_veteran_drill');
    const deployed = manager.getDeployedVeterans();
    const totalRetinuePower = deployed.reduce(
        (sum, v) => sum + getVeteranCombatRating(v.unitType, v.rank, v.traitId),
        0,
    );

    const rerender = () => {
        cb.onStateChanged();
        renderRetinueHeroModalContent(host, manager, state, cb);
    };

    // Segmented tab switcher + live treasury summary
    const tabBar = h('div', {
        style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:12px;border-bottom:1px solid rgba(251,191,36,0.22);',
    },
        h('div', {
            style: 'display:inline-flex;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.22);border-radius:6px;padding:3px;gap:3px;',
        },
            h('button', {
                attrs: { type: 'button', 'data-retinue-tab': 'retinue' },
                style: `padding:6px 14px;font-size:12.5px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;background:${state.activeTab === 'retinue' ? 'rgba(217,119,6,0.32)' : 'transparent'};color:${state.activeTab === 'retinue' ? '#fef3c7' : '#94a3b8'};`,
                onClick: () => {
                    state.activeTab = 'retinue';
                    renderRetinueHeroModalContent(host, manager, state, cb);
                },
            }, `Veteran Retinue (${deployed.length}/${MAX_DEPLOYED_RETINUE})`),
            h('button', {
                attrs: { type: 'button', 'data-retinue-tab': 'hero' },
                style: `padding:6px 14px;font-size:12.5px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;background:${state.activeTab === 'hero' ? 'rgba(217,119,6,0.32)' : 'transparent'};color:${state.activeTab === 'hero' ? '#fef3c7' : '#94a3b8'};`,
                onClick: () => {
                    state.activeTab = 'hero';
                    renderRetinueHeroModalContent(host, manager, state, cb);
                },
            }, `Commander & Relics${manager.heroState.skillPoints > 0 ? ` (${manager.heroState.skillPoints} pt)` : ''}`),
        ),
        h('div', {
            style: 'display:flex;align-items:center;gap:14px;font-size:12px;color:#cbd5e1;font-variant-numeric:tabular-nums;',
        },
            h('span', { style: 'color:#fbbf24;font-weight:600;' }, `Glory ${manager.warGlory}`),
            h('span', { style: 'color:#64748b;' }, '·'),
            h('span', { style: 'color:#facc15;font-weight:600;' }, `Gold ${manager.treasuryGold}`),
            h('span', { style: 'color:#64748b;' }, '·'),
            h('span', { style: 'color:#4ade80;font-weight:600;' }, `Wood ${manager.treasuryWood}`),
        ),
    );

    if (state.activeTab === 'hero') {
        const hero = manager.heroState;
        const xpPct = Math.max(0, Math.min(100, Math.round((hero.xp / Math.max(1, hero.maxXp)) * 100)));
        const skillRows: Array<{ slot: 1 | 2 | 3 | 4; label: string; rank: number; maxRank: number; minLevel: number }> = [
            { slot: 1, label: 'Primary Combat Art', rank: hero.skill1Rank, maxRank: 3, minLevel: 1 },
            { slot: 2, label: 'Tactical Command Aura', rank: hero.skill2Rank, maxRank: 3, minLevel: 1 },
            { slot: 3, label: 'Arcane / Defensive Mastery', rank: hero.skill3Rank, maxRank: 3, minLevel: 1 },
            { slot: 4, label: 'Dynasty Ultimate (Lv 4+)', rank: hero.ultimateRank, maxRank: 1, minLevel: 4 },
        ];

        const inventoryNodes = hero.inventory.map((itemId, idx) => {
            if (!itemId) {
                return h('div', {
                    style: 'padding:10px;background:rgba(15,23,42,0.55);border:1px dashed rgba(148,163,184,0.28);border-radius:6px;display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:58px;font-size:11.5px;color:#64748b;',
                }, `Slot ${idx + 1} · Empty`);
            }
            const def = ITEM_DATABASE[itemId];
            const hex = def ? def.color.toString(16).padStart(6, '0') : 'fbbf24';
            return h('div', {
                style: `padding:10px;background:rgba(15,23,42,0.85);border:1px solid #${hex};border-radius:6px;display:flex;flex-direction:column;gap:3px;min-height:58px;`,
                title: def?.description || itemId,
            },
                h('div', { style: `font-size:12px;font-weight:700;color:#${hex};` }, def?.name || itemId),
                h('div', { style: 'font-size:11px;color:#94a3b8;' }, def?.description || 'Equipped battle artifact'),
            );
        });

        const heroView = h('div', { style: 'display:flex;flex-direction:column;gap:16px;' },
            h('div', {
                style: 'background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.2);border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:12px;',
            },
                h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;' },
                    h('div', null,
                        h('h3', { style: 'margin:0;color:#f8fafc;font-size:17px;font-weight:700;' }, hero.heroName),
                        h('div', { style: 'font-size:12px;color:#94a3b8;margin-top:2px;font-variant-numeric:tabular-nums;' },
                            `Level ${hero.level}${council.heroBonusLevels > 0 ? ` (+${council.heroBonusLevels} Council)` : ''} · XP ${hero.xp} / ${hero.maxXp} · Skill Points: ${hero.skillPoints}`,
                        ),
                    ),
                    h('span', { style: 'font-size:12px;font-weight:600;color:#fbbf24;font-variant-numeric:tabular-nums;' }, `${xpPct}% to Level ${Math.min(10, hero.level + 1)}`),
                ),
                h('div', { style: 'height:6px;background:rgba(148,163,184,0.18);border-radius:3px;overflow:hidden;' },
                    h('div', { style: `height:100%;width:${xpPct}%;background:#f59e0b;transition:width 180ms ease;` }),
                ),
                h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:4px;' },
                    ...skillRows.map((sk) => {
                        const maxed = sk.rank >= sk.maxRank;
                        const unlockedLevel = hero.level >= sk.minLevel;
                        const canSpend = hero.skillPoints > 0 && !maxed && unlockedLevel;
                        return h('div', {
                            style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;background:rgba(2,6,23,0.45);border:1px solid rgba(148,163,184,0.16);border-radius:6px;',
                        },
                            h('div', null,
                                h('div', { style: 'font-size:12.5px;font-weight:600;color:#f1f5f9;' }, sk.label),
                                h('div', { style: 'font-size:11px;color:#94a3b8;font-variant-numeric:tabular-nums;' }, `Rank ${sk.rank} / ${sk.maxRank}`),
                            ),
                            h('button', {
                                attrs: { type: 'button', 'data-hero-skill': String(sk.slot) },
                                disabled: !canSpend,
                                style: `padding:5px 10px;font-size:11.5px;font-weight:600;border-radius:4px;border:1px solid ${canSpend ? '#f59e0b' : 'rgba(148,163,184,0.2)'};background:${canSpend ? 'rgba(217,119,6,0.28)' : 'transparent'};color:${canSpend ? '#fef3c7' : '#64748b'};cursor:${canSpend ? 'pointer' : 'not-allowed'};white-space:nowrap;`,
                                onClick: () => {
                                    if (manager.spendHeroSkillPoint(sk.slot)) rerender();
                                },
                            }, maxed ? 'Maxed' : (!unlockedLevel ? `Lv ${sk.minLevel}` : '+ Train')),
                        );
                    }),
                ),
            ),
            h('div', { style: 'display:flex;flex-direction:column;gap:8px;' },
                h('div', { style: 'font-size:13px;font-weight:700;color:#e2e8f0;' }, 'Equipped Artifact Inventory'),
                h('div', { style: 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;' }, ...inventoryNodes),
            ),
        );

        host.replaceChildren(tabBar, heroView);
        return;
    }

    // Tab 1: Persistent Veteran Retinue Command
    const readinessStrip = h('div', {
        style: 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:12px 14px;background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:8px;font-variant-numeric:tabular-nums;',
    },
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Deployed Vanguard Slots'),
            h('div', { style: 'font-size:16px;font-weight:700;color:#f8fafc;margin-top:2px;' }, `${deployed.length} / ${MAX_DEPLOYED_RETINUE} Active`),
        ),
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Combined Retinue Power'),
            h('div', { style: 'font-size:16px;font-weight:700;color:#38bdf8;margin-top:2px;' }, `${totalRetinuePower} Power`),
        ),
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'War Council & Doctrine Scaling'),
            h('div', { style: 'font-size:13.5px;font-weight:600;color:#34d399;margin-top:4px;' },
                `+${Math.round((council.retinueHpBonusPct + (hasDrill ? 0.25 : 0)) * 100)}% HP · +${Math.round((council.retinueDmgBonusPct + (hasDrill ? 0.25 : 0)) * 100)}% Dmg`,
            ),
        ),
    );

    const renderVetCard = (vet: VeteranUnit) => {
        const isDeployed = vet.deployed !== false;
        const unitLabel = getVeteranUnitLabel(vet.unitType);
        const trait = vet.traitId ? VETERAN_TRAITS[vet.traitId] : null;
        const promoCost = getVeteranPromotionCost(vet.rank);
        const canPromote = promoCost !== null && manager.treasuryGold >= promoCost.gold && manager.warGlory >= promoCost.glory;
        const bonuses = getVeteranStatBonuses(
            vet.rank,
            vet.traitId,
            council.retinueHpBonusPct,
            council.retinueDmgBonusPct,
            hasDrill,
        );
        const rating = getVeteranCombatRating(vet.unitType, vet.rank, vet.traitId);
        const traitOpen = state.expandedTraitVetId === vet.id;

        const cardChildren: Node[] = [
            h('div', { style: 'display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;' },
                h('div', { style: 'min-width:0;' },
                    h('div', { style: 'display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;' },
                        h('strong', { style: 'color:#f8fafc;font-size:14px;' }, vet.name),
                        h('span', { style: 'color:#fbbf24;font-size:12.5px;letter-spacing:1px;' }, stars(vet.rank)),
                        h('span', { style: `font-size:11.5px;font-weight:600;color:${isDeployed ? '#38bdf8' : '#64748b'};` }, isDeployed ? 'Deployed' : 'Reserve'),
                    ),
                    h('div', { style: 'font-size:11.5px;color:#94a3b8;margin-top:3px;font-variant-numeric:tabular-nums;' },
                        `${unitLabel} · ${vet.battlesSurvived} Battles · ${vet.kills} Kills · Power ${rating}${vet.originProvince ? ` · ${vet.originProvince}` : ''}`,
                    ),
                    h('div', { style: 'font-size:11.5px;color:#34d399;margin-top:4px;font-variant-numeric:tabular-nums;' },
                        `Effective RTS Stats: +${Math.round(bonuses.hpPct * 100)}% HP · +${Math.round(bonuses.dmgPct * 100)}% Dmg${trait ? ` · Honor: ${trait.name}` : ' · No Battle Honor'}`,
                    ),
                ),
                h('div', { style: 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;' },
                    h('button', {
                        attrs: { type: 'button', 'data-retinue-deploy': vet.id },
                        style: `padding:5px 10px;font-size:11.5px;font-weight:600;border-radius:4px;cursor:pointer;white-space:nowrap;border:1px solid ${isDeployed ? 'rgba(56,189,248,0.5)' : 'rgba(148,163,184,0.28)'};background:${isDeployed ? 'rgba(56,189,248,0.16)' : 'rgba(15,23,42,0.7)'};color:${isDeployed ? '#e0f2fe' : '#cbd5e1'};`,
                        onClick: () => {
                            if (manager.toggleVeteranDeployment(vet.id)) {
                                rerender();
                            } else {
                                cb.onNotice(`All ${MAX_DEPLOYED_RETINUE} deployed retinue slots are full. Move a squad to Reserve first.`);
                            }
                        },
                    }, isDeployed ? 'Move to Reserve' : 'Deploy Squad'),
                    promoCost
                        ? h('button', {
                            attrs: { type: 'button', 'data-retinue-promote': vet.id },
                            disabled: !canPromote,
                            style: `padding:5px 10px;font-size:11.5px;font-weight:600;border-radius:4px;white-space:nowrap;border:1px solid ${canPromote ? '#f59e0b' : 'rgba(148,163,184,0.2)'};background:${canPromote ? 'rgba(217,119,6,0.26)' : 'transparent'};color:${canPromote ? '#fef3c7' : '#64748b'};cursor:${canPromote ? 'pointer' : 'not-allowed'};`,
                            onClick: () => {
                                if (manager.promoteVeteran(vet.id)) rerender();
                            },
                        }, `Promote (${promoCost.gold}g, ${promoCost.glory} Gl)`)
                        : h('span', { style: 'font-size:11.5px;font-weight:600;color:#fbbf24;padding:0 6px;' }, 'Gold Rank'),
                    h('button', {
                        attrs: { type: 'button', 'data-retinue-trait-open': vet.id },
                        style: `padding:5px 10px;font-size:11.5px;font-weight:600;border-radius:4px;cursor:pointer;white-space:nowrap;border:1px solid ${traitOpen ? '#fbbf24' : 'rgba(148,163,184,0.28)'};background:${traitOpen ? 'rgba(251,191,36,0.16)' : 'transparent'};color:${traitOpen ? '#fde68a' : '#cbd5e1'};`,
                        onClick: () => {
                            state.expandedTraitVetId = traitOpen ? null : vet.id;
                            renderRetinueHeroModalContent(host, manager, state, cb);
                        },
                    }, trait ? 'Change Honor' : 'Assign Honor'),
                ),
            ),
        ];

        if (traitOpen) {
            const traitBtns = (Object.keys(VETERAN_TRAITS) as VeteranTraitId[]).map((tId) => {
                const tDef = VETERAN_TRAITS[tId];
                const isCurrent = vet.traitId === tId;
                const canAfford = !isCurrent && manager.treasuryGold >= tDef.costGold && manager.warGlory >= tDef.costGlory;
                return h('button', {
                    attrs: { type: 'button', 'data-assign-trait': `${vet.id}:${tId}` },
                    disabled: isCurrent || !canAfford,
                    style: `text-align:left;padding:8px 10px;border-radius:5px;border:1px solid ${isCurrent ? '#10b981' : (canAfford ? 'rgba(251,191,36,0.35)' : 'rgba(148,163,184,0.16)')};background:${isCurrent ? 'rgba(16,185,129,0.14)' : 'rgba(2,6,23,0.55)'};cursor:${canAfford ? 'pointer' : 'default'};`,
                    onClick: () => {
                        if (manager.assignVeteranTrait(vet.id, tId)) {
                            state.expandedTraitVetId = null;
                            rerender();
                        }
                    },
                },
                    h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;' },
                        h('span', { style: `font-size:12px;font-weight:700;color:${isCurrent ? '#34d399' : '#f8fafc'};` }, tDef.name),
                        h('span', { style: 'font-size:10.5px;color:#fbbf24;font-variant-numeric:tabular-nums;' }, isCurrent ? 'Active' : `${tDef.costGold}g · ${tDef.costGlory} Gl`),
                    ),
                    h('div', { style: 'font-size:11px;color:#94a3b8;margin-top:2px;line-height:1.35;' }, tDef.summary),
                );
            });
            cardChildren.push(
                h('div', {
                    style: 'margin-top:10px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;',
                }, ...traitBtns),
            );
        }

        return h('div', {
            attrs: { 'data-veteran-card': vet.id },
            style: `padding:12px 14px;border-radius:7px;background:${isDeployed ? 'rgba(15,23,42,0.78)' : 'rgba(15,23,42,0.42)'};border:1px solid ${isDeployed ? 'rgba(56,189,248,0.32)' : 'rgba(148,163,184,0.16)'};`,
        }, ...cardChildren);
    };

    const rosterSection = h('div', { style: 'display:flex;flex-direction:column;gap:8px;' },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;' },
            h('div', { style: 'font-size:13px;font-weight:700;color:#e2e8f0;' }, `Standing Retinue Roster (${manager.veterans.length}/${MAX_RETINUE_ROSTER})`),
            h('div', { style: 'font-size:11.5px;color:#94a3b8;' }, 'Deployed squads spawn with your Hero in RTS battles and reinforce Auto-Resolve'),
        ),
        manager.veterans.length === 0
            ? h('div', { style: 'padding:18px;text-align:center;font-size:12.5px;color:#94a3b8;background:rgba(15,23,42,0.4);border-radius:6px;' }, 'No veteran squads in your retinue yet. Recruit a vanguard squad below.')
            : h('div', { style: 'display:flex;flex-direction:column;gap:8px;max-height:245px;overflow-y:auto;padding-right:2px;' }, ...manager.veterans.map(renderVetCard)),
    );

    const rosterFull = manager.veterans.length >= MAX_RETINUE_ROSTER;
    const recruitCards = RECRUITABLE_RETINUE.map((tpl) => {
        const canAfford =
            !rosterFull &&
            manager.treasuryGold >= tpl.costGold &&
            manager.treasuryWood >= tpl.costWood &&
            manager.warGlory >= tpl.costGlory;
        return h('div', {
            style: 'padding:10px 12px;background:rgba(15,23,42,0.55);border:1px solid rgba(148,163,184,0.18);border-radius:6px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;',
        },
            h('div', null,
                h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;' },
                    h('strong', { style: 'font-size:12.5px;color:#f8fafc;' }, tpl.name),
                    h('span', { style: 'font-size:11px;color:#fbbf24;' }, stars(tpl.startingRank)),
                ),
                h('div', { style: 'font-size:11px;color:#94a3b8;margin-top:2px;' }, `${tpl.role} · ${tpl.description}`),
            ),
            h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;' },
                h('span', { style: 'font-size:11px;color:#cbd5e1;font-variant-numeric:tabular-nums;' }, `${tpl.costGold}g · ${tpl.costWood}w · ${tpl.costGlory} Gl`),
                h('button', {
                    attrs: { type: 'button', 'data-recruit-retinue': tpl.id },
                    disabled: !canAfford,
                    style: `padding:4px 10px;font-size:11.5px;font-weight:600;border-radius:4px;white-space:nowrap;border:1px solid ${canAfford ? '#f59e0b' : 'rgba(148,163,184,0.2)'};background:${canAfford ? 'rgba(217,119,6,0.28)' : 'transparent'};color:${canAfford ? '#fef3c7' : '#64748b'};cursor:${canAfford ? 'pointer' : 'not-allowed'};`,
                    onClick: () => {
                        if (manager.recruitVeteran(tpl.id)) {
                            rerender();
                        }
                    },
                }, rosterFull ? 'Roster Full' : 'Recruit'),
            ),
        );
    });

    const recruitSection = h('div', { style: 'display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16);' },
        h('div', { style: 'font-size:13px;font-weight:700;color:#e2e8f0;' }, 'Muster New Veteran Squad'),
        h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;' }, ...recruitCards),
    );

    host.replaceChildren(tabBar, readinessStrip, rosterSection, recruitSection);
}

export interface WarCouncilModalState {
    activeTab: 'chambers' | 'charters';
    selectedProvinceId: string | null;
}

/**
 * Renders the interactive Dynasty War Council & Territory Charters modal content.
 */
export function renderWarCouncilModalContent(
    host: HTMLElement,
    manager: WorldCampaignManager,
    state: WarCouncilModalState,
    cb: RetinueModalCallbacks,
): void {
    const summary = manager.getCouncilSummary();
    const playerProvinces: ProvinceNode[] = [];
    for (const p of manager.provinces.values()) {
        if (p.owner === 0) playerProvinces.push(p);
    }
    if (!state.selectedProvinceId || !playerProvinces.some((p) => p.id === state.selectedProvinceId)) {
        state.selectedProvinceId = playerProvinces[0]?.id ?? null;
    }

    const rerender = () => {
        cb.onStateChanged();
        renderWarCouncilModalContent(host, manager, state, cb);
    };

    const tabBar = h('div', {
        style: 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:12px;border-bottom:1px solid rgba(251,191,36,0.22);',
    },
        h('div', {
            style: 'display:inline-flex;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.22);border-radius:6px;padding:3px;gap:3px;',
        },
            h('button', {
                attrs: { type: 'button', 'data-council-tab': 'chambers' },
                style: `padding:6px 14px;font-size:12.5px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;background:${state.activeTab === 'chambers' ? 'rgba(217,119,6,0.32)' : 'transparent'};color:${state.activeTab === 'chambers' ? '#fef3c7' : '#94a3b8'};`,
                onClick: () => {
                    state.activeTab = 'chambers';
                    renderWarCouncilModalContent(host, manager, state, cb);
                },
            }, `Council Chambers (${summary.unlockedCount}/${summary.totalCount})`),
            h('button', {
                attrs: { type: 'button', 'data-council-tab': 'charters' },
                style: `padding:6px 14px;font-size:12.5px;font-weight:600;border:none;border-radius:4px;cursor:pointer;white-space:nowrap;background:${state.activeTab === 'charters' ? 'rgba(217,119,6,0.32)' : 'transparent'};color:${state.activeTab === 'charters' ? '#fef3c7' : '#94a3b8'};`,
                onClick: () => {
                    state.activeTab = 'charters';
                    renderWarCouncilModalContent(host, manager, state, cb);
                },
            }, `Territory Charters (${playerProvinces.filter((p) => p.councilCharter).length}/${playerProvinces.length})`),
        ),
        h('div', {
            style: 'display:flex;align-items:center;gap:14px;font-size:12px;color:#cbd5e1;font-variant-numeric:tabular-nums;',
        },
            h('span', { style: 'color:#fbbf24;font-weight:600;' }, `Glory ${manager.warGlory}`),
            h('span', { style: 'color:#64748b;' }, '·'),
            h('span', { style: 'color:#facc15;font-weight:600;' }, `Gold ${manager.treasuryGold}`),
            h('span', { style: 'color:#64748b;' }, '·'),
            h('span', { style: 'color:#93c5fd;font-weight:600;' }, `Stone ${manager.treasuryStone}`),
        ),
    );

    const impactStrip = h('div', {
        style: 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;padding:10px 14px;background:rgba(15,23,42,0.65);border:1px solid rgba(148,163,184,0.18);border-radius:8px;font-variant-numeric:tabular-nums;',
    },
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Council Vanguard Power'),
            h('div', { style: 'font-size:14.5px;font-weight:700;color:#38bdf8;margin-top:2px;' }, `+${summary.autoResolvePowerBonus}`),
        ),
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Retinue Scaling'),
            h('div', { style: 'font-size:14.5px;font-weight:700;color:#34d399;margin-top:2px;' }, `+${Math.round(summary.retinueHpBonusPct * 100)}% HP / +${Math.round(summary.retinueDmgBonusPct * 100)}% Dmg`),
        ),
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Battle Starting Chest'),
            h('div', { style: 'font-size:14.5px;font-weight:700;color:#facc15;margin-top:2px;' }, `+${summary.startingGoldBonus}g · +${summary.startingWoodBonus}w`),
        ),
        h('div', null,
            h('div', { style: 'font-size:11px;color:#94a3b8;' }, 'Realm Tribute & Glory'),
            h('div', { style: 'font-size:14.5px;font-weight:700;color:#fbbf24;margin-top:2px;' }, `+${Math.round(summary.tributeBonusPct * 100)}% · +${summary.gloryPerTurn} Gl/t`),
        ),
    );

    if (state.activeTab === 'chambers') {
        const chambers: Array<{ id: CouncilChamber; title: string; subtitle: string }> = [
            { id: 'Marshal', title: 'Marshal of the Vanguard', subtitle: 'Retinue lethality & siege command' },
            { id: 'Steward', title: 'Steward of the Realm', subtitle: 'War chests & provincial tithes' },
            { id: 'Archmage', title: 'Archmage of the Aether', subtitle: 'Hero levels, Glory & sanctuary wards' },
        ];

        const columns = chambers.map((ch) => {
            const upgrades = Object.values(WAR_COUNCIL_UPGRADES)
                .filter((u) => u.chamber === ch.id)
                .sort((a, b) => a.tier - b.tier);

            return h('div', {
                style: 'background:rgba(15,23,42,0.6);border:1px solid rgba(148,163,184,0.18);border-radius:8px;padding:14px;display:flex;flex-direction:column;gap:10px;',
            },
                h('div', { style: 'padding-bottom:8px;border-bottom:1px solid rgba(148,163,184,0.14);' },
                    h('div', { style: 'font-size:14px;font-weight:700;color:#fbbf24;' }, ch.title),
                    h('div', { style: 'font-size:11.5px;color:#94a3b8;margin-top:2px;' }, ch.subtitle),
                ),
                ...upgrades.map((u) => {
                    const unlocked = manager.councilUpgrades.has(u.id);
                    const prereqMet = !u.prerequisiteId || manager.councilUpgrades.has(u.prerequisiteId);
                    const affordable = manager.treasuryGold >= u.costGold && manager.warGlory >= u.costGlory;
                    const canUnlock = !unlocked && prereqMet && affordable;

                    return h('div', {
                        attrs: { 'data-council-upgrade': u.id },
                        style: `padding:10px 11px;border-radius:6px;background:${unlocked ? 'rgba(16,185,129,0.12)' : 'rgba(2,6,23,0.48)'};border:1px solid ${unlocked ? 'rgba(16,185,129,0.45)' : 'rgba(148,163,184,0.16)'};display:flex;flex-direction:column;gap:6px;`,
                    },
                        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;' },
                            h('strong', { style: `font-size:12.5px;color:${unlocked ? '#34d399' : '#f8fafc'};` }, `Tier ${u.tier} · ${u.name}`),
                            h('span', { style: 'font-size:11px;color:#fbbf24;font-variant-numeric:tabular-nums;white-space:nowrap;' }, `${u.costGold}g · ${u.costGlory} Gl`),
                        ),
                        h('div', { style: 'font-size:11.5px;color:#cbd5e1;line-height:1.38;' }, u.summary),
                        unlocked
                            ? h('div', { style: 'font-size:11.5px;font-weight:700;color:#34d399;' }, 'Enacted by War Council')
                            : h('button', {
                                attrs: { type: 'button', 'data-council-unlock': u.id },
                                disabled: !canUnlock,
                                style: `width:100%;padding:5px 8px;font-size:11.5px;font-weight:600;border-radius:4px;border:1px solid ${canUnlock ? '#f59e0b' : 'rgba(148,163,184,0.2)'};background:${canUnlock ? 'rgba(217,119,6,0.28)' : 'transparent'};color:${canUnlock ? '#fef3c7' : '#64748b'};cursor:${canUnlock ? 'pointer' : 'not-allowed'};`,
                                onClick: () => {
                                    if (manager.unlockCouncilUpgrade(u.id)) rerender();
                                },
                            }, !prereqMet ? `Requires Tier ${u.tier - 1}` : (affordable ? 'Enact Council Decree' : 'Insufficient Gold / Glory')),
                    );
                }),
            );
        });

        host.replaceChildren(
            tabBar,
            impactStrip,
            h('div', { style: 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;max-height:430px;overflow-y:auto;' }, ...columns),
        );
        return;
    }

    // Tab 2: Territory War Council Charters
    const selectedProv = playerProvinces.find((p) => p.id === state.selectedProvinceId) ?? null;

    const provinceList = h('div', {
        style: 'display:flex;flex-direction:column;gap:6px;max-height:380px;overflow-y:auto;padding-right:4px;',
    },
        ...playerProvinces.map((prov) => {
            const active = prov.id === selectedProv?.id;
            const charterDef = prov.councilCharter ? TERRITORY_CHARTERS[prov.councilCharter] : null;
            return h('button', {
                attrs: { type: 'button', 'data-charter-province': prov.id },
                style: `text-align:left;padding:10px 12px;border-radius:6px;cursor:pointer;border:1px solid ${active ? '#fbbf24' : 'rgba(148,163,184,0.18)'};background:${active ? 'rgba(217,119,6,0.18)' : 'rgba(15,23,42,0.55)'};`,
                onClick: () => {
                    state.selectedProvinceId = prov.id;
                    renderWarCouncilModalContent(host, manager, state, cb);
                },
            },
                h('div', { style: 'font-size:12.5px;font-weight:700;color:#f8fafc;' }, prov.name),
                h('div', { style: 'font-size:11px;color:#94a3b8;margin-top:2px;' },
                    `${prov.biome} · ${charterDef ? `Charter: ${charterDef.shortTag}` : 'No Charter Enacted'}`,
                ),
            );
        }),
    );

    const charterGrid = selectedProv
        ? h('div', { style: 'display:flex;flex-direction:column;gap:10px;' },
            h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;' },
                h('div', { style: 'font-size:14px;font-weight:700;color:#f8fafc;' }, `Territory Charters for ${selectedProv.name}`),
                h('div', { style: 'font-size:11.5px;color:#94a3b8;' },
                    selectedProv.councilCharter ? `Active: ${TERRITORY_CHARTERS[selectedProv.councilCharter].name}` : 'Select a regional charter to enact',
                ),
            ),
            h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;' },
                ...(Object.keys(TERRITORY_CHARTERS) as TerritoryCharterId[]).map((cId) => {
                    const def = TERRITORY_CHARTERS[cId];
                    const isActive = selectedProv.councilCharter === cId;
                    const canAfford =
                        !isActive &&
                        manager.treasuryGold >= def.costGold &&
                        manager.treasuryStone >= def.costStone &&
                        manager.warGlory >= def.costGlory;
                    return h('div', {
                        style: `padding:12px;border-radius:6px;background:${isActive ? 'rgba(16,185,129,0.14)' : 'rgba(15,23,42,0.62)'};border:1px solid ${isActive ? 'rgba(16,185,129,0.5)' : 'rgba(148,163,184,0.18)'};display:flex;flex-direction:column;justify-content:space-between;gap:8px;`,
                    },
                        h('div', null,
                            h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px;' },
                                h('strong', { style: `font-size:13px;color:${isActive ? '#34d399' : '#fbbf24'};` }, def.name),
                                h('span', { style: 'font-size:11px;color:#cbd5e1;font-variant-numeric:tabular-nums;' }, `${def.costGold}g · ${def.costStone}s · ${def.costGlory} Gl`),
                            ),
                            h('div', { style: 'font-size:11.5px;color:#cbd5e1;margin-top:4px;line-height:1.4;' }, def.summary),
                        ),
                        isActive
                            ? h('div', { style: 'font-size:11.5px;font-weight:700;color:#34d399;' }, 'Active Charter')
                            : h('button', {
                                attrs: { type: 'button', 'data-enact-charter': cId },
                                disabled: !canAfford,
                                style: `width:100%;padding:5px 8px;font-size:11.5px;font-weight:600;border-radius:4px;border:1px solid ${canAfford ? '#f59e0b' : 'rgba(148,163,184,0.2)'};background:${canAfford ? 'rgba(217,119,6,0.28)' : 'transparent'};color:${canAfford ? '#fef3c7' : '#64748b'};cursor:${canAfford ? 'pointer' : 'not-allowed'};`,
                                onClick: () => {
                                    if (manager.enactProvinceCharter(selectedProv.id, cId)) rerender();
                                },
                            }, canAfford ? 'Enact Territory Charter' : 'Insufficient Resources'),
                    );
                }),
            ),
        )
        : h('div', { style: 'padding:24px;text-align:center;color:#94a3b8;' }, 'No player-controlled provinces available.');

    host.replaceChildren(
        tabBar,
        impactStrip,
        h('div', { style: 'display:grid;grid-template-columns:230px minmax(0,1fr);gap:14px;' }, provinceList, charterGrid),
    );
}

/**
 * Compact preview rendered inside the Battle Resolution modal so players see
 * which Persistent Veteran Retinue squads and War Council bonuses enter the fight.
 */
export function buildBattleRetinuePreview(
    manager: WorldCampaignManager,
    province: ProvinceNode,
): HTMLElement {
    const deployed = manager.getDeployedVeterans();
    const council = manager.getCouncilSummary();
    const charter = province.owner === 0 && province.councilCharter
        ? TERRITORY_CHARTERS[province.councilCharter]
        : null;

    const squadLine = deployed.length > 0
        ? deployed.map((v) => `${v.name} (${stars(v.rank).replace(/☆/g, '')})`).join(' · ')
        : 'No retinue squads deployed (assign in Retinue & Hero)';

    return h('div', {
        attrs: { 'data-battle-retinue-preview': 'true' },
        style: 'background:rgba(15,23,42,0.7);border:1px solid rgba(148,163,184,0.2);border-radius:6px;padding:10px 14px;margin-bottom:14px;display:flex;flex-direction:column;gap:4px;font-size:12px;font-variant-numeric:tabular-nums;',
    },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;' },
            h('strong', { style: 'color:#f8fafc;' }, `Deployed Retinue (${deployed.length}/${MAX_DEPLOYED_RETINUE})`),
            h('span', { style: 'color:#fbbf24;font-size:11.5px;' },
                `${manager.heroState.heroName} Lv ${manager.heroState.level + council.heroBonusLevels}` +
                (council.unlockedCount > 0 ? ` · War Council +${council.autoResolvePowerBonus} Power` : '') +
                (charter ? ` · ${charter.name}` : ''),
            ),
        ),
        h('div', { style: 'color:#94a3b8;font-size:11.5px;' }, squadLine),
    );
}
