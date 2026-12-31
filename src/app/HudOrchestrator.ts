import { ActiveEntities, Selected, Transform, TowerDefenseState, SuperweaponState } from '../ecs/Components';
import { TD_WAVES } from '../td/TowerDefenseManager';
import { SUPERWEAPON_DATABASE } from '../superweapons/SuperweaponManager';
import { WeatherForecastStripHUD, collectWeatherForecastStripSnapshot } from '../ui/hud/WeatherForecastStripHUD';
import { HeroCommandBarHUD } from '../ui/hud/HeroCommandBarHUD';
import { DynasticEconomyHUD } from '../ui/hud/DynasticEconomyHUD';
import { StrategicOpsHUD } from '../ui/hud/StrategicOpsHUD';
import { StrongholdCommandHUD } from '../ui/hud/StrongholdCommandHUD';
import { CelestialBoonHUD } from '../ui/hud/CelestialBoonHUD';
import { AdmiraltyCovertHUD } from '../ui/hud/AdmiraltyCovertHUD';
import { AchievementToastHUD } from '../ui/hud/AchievementToastHUD';
import { AchievementManager } from '../achievements/AchievementManager';
import type { Game } from '../Game';

export interface HudOrchestratorDeps {
    game: Game;
    onRequestUiUpdate: () => void;
    openWeatherForecastModal: () => void;
    openHeroSheetModal: (heroId?: number) => void;
    openAgeModal: () => void;
    openDiplomacyModal: () => void;
    openMarketModal: () => void;
    openCastleModal: () => void;
    openHallOfValorModal?: (focusAchievementId?: string) => void;
    achievementManager?: AchievementManager;
    doc?: Document;
    win?: { innerWidth: number; innerHeight: number };
    mountTo?: HTMLElement | null;
}

export interface FloatingHudCollection {
    weatherForecastStripHud: WeatherForecastStripHUD;
    heroCommandBarHud: HeroCommandBarHUD;
    dynasticEconomyHud: DynasticEconomyHUD;
    strategicOpsHud: StrategicOpsHUD;
    strongholdCommandHud: StrongholdCommandHUD;
    celestialBoonHud: CelestialBoonHUD;
    admiraltyCovertHud: AdmiraltyCovertHUD;
    achievementToastHud: AchievementToastHUD;
}

export interface HudOrchestrator {
    readonly huds: FloatingHudCollection;
    readonly achievementManager: AchievementManager;
    hideFloatingHuds(): void;
    updateFloatingHuds(showActiveMatchHuds: boolean): void;
    updateMusicPillUI(): void;
    updateTDTopBar(): void;
    updateSuperweaponTopBar(): void;
    destroy(): void;
}

/**
 * Coordinates the floating tactical command strips (Weather, Hero, Dynastic Economy,
 * Strategic Ops, Stronghold, Celestial & Relic Boons) alongside the Music Intensity,
 * Tower Defense, and Superweapon top-bar widgets.
 */
export function createHudOrchestrator(deps: HudOrchestratorDeps): HudOrchestrator {
    const {
        game,
        onRequestUiUpdate,
        openWeatherForecastModal,
        openHeroSheetModal,
        openAgeModal,
        openDiplomacyModal,
        openMarketModal,
        openCastleModal,
    } = deps;
    const doc = deps.doc ?? (typeof document !== 'undefined' ? document : undefined);
    const win = deps.win ?? (typeof window !== 'undefined' ? window : { innerWidth: 1280, innerHeight: 720 });
    const hudOptions = deps.mountTo !== undefined ? { mountTo: deps.mountTo } : undefined;
    const containerOpt = deps.mountTo ?? undefined;

    const focusCameraOn = (x: number, y: number, pingColor?: number, pingDuration = 1.8) => {
        game.camera.x = -x * game.camera.scale + win.innerWidth / 2;
        game.camera.y = -y * game.camera.scale + win.innerHeight / 2;
        if (pingColor !== undefined) {
            game.renderManager?.addMinimapPing?.(x, y, pingColor, pingDuration);
        }
    };

    const weatherForecastStripHud = new WeatherForecastStripHUD({
        container: containerOpt,
        onOpenAlmanac: () => openWeatherForecastModal(),
    });

    const heroCommandBarHud = new HeroCommandBarHUD({
        container: containerOpt,
        onSelectHero: (heroId, focusCamera) => {
            game.audio.playUIClick();
            const count = ActiveEntities.count;
            const dense = ActiveEntities.dense;
            for (let k = 0; k < count; k++) {
                const idx = dense[k];
                Selected[idx] = idx === heroId ? 1 : 0;
            }
            if (focusCamera) {
                focusCameraOn(Transform.x[heroId], Transform.y[heroId]);
            }
            onRequestUiUpdate();
        },
        onCastAbility: (heroId, abilityName) => {
            game.audio.playUIClick();
            game.requestHeroAbilityForEntity(heroId, abilityName);
            onRequestUiUpdate();
        },
        onLearnSkill: (heroId, skillIdx) => {
            game.audio.playUIClick();
            game.requestUiAction('learnHeroSkill', { actor: heroId, value: skillIdx });
            onRequestUiUpdate();
        },
        onToggleAutoCast: (heroId, autoCastFlag) => {
            game.audio.playUIClick();
            game.requestUiAction('toggleAutoCast', { actor: heroId, value: autoCastFlag });
            onRequestUiUpdate();
        },
        onChooseAscendancy: (heroId, path) => {
            game.audio.playUIClick();
            game.requestUiAction('chooseAscendancy', { actor: heroId, value: path });
            onRequestUiUpdate();
        },
        onUseItem: (heroId, slotIndex) => {
            game.audio.playUIClick();
            game.requestUseItem(heroId, slotIndex);
            onRequestUiUpdate();
        },
        onDropItem: (heroId, slotIndex) => {
            game.audio.playUIClick();
            game.requestUiAction('dropItem', { actor: heroId, value: slotIndex });
            onRequestUiUpdate();
        },
        onOpenHeroSheet: (heroId) => openHeroSheetModal(heroId),
        onFocusBoss: (boss) => {
            game.audio.playUIClick();
            const targetLayer: 0 | 1 = boss.layer === 1 ? 1 : 0;
            if (game.currentViewLayer !== targetLayer) {
                game.currentViewLayer = targetLayer;
            }
            focusCameraOn(boss.worldX, boss.worldY);
            onRequestUiUpdate();
        },
    });

    const dynasticEconomyHud = new DynasticEconomyHUD({
        container: deps.mountTo !== undefined ? deps.mountTo : undefined,
        onOpenAgeModal: () => openAgeModal(),
        onOpenDiplomacyModal: () => openDiplomacyModal(),
        onOpenMarketModal: () => openMarketModal(),
        onFocusPosition: (x, y) => {
            game.audio.playUIClick();
            focusCameraOn(x, y, 0xfbbf24, 1.8);
        },
        onGiftCityStateGold: (cityStateId) => {
            game.audio.playUIClick();
            game.requestUiAction('cityStateGoldTribute', { actor: cityStateId });
            onRequestUiUpdate();
        },
        onCallCityStateToArms: (cityStateId) => {
            game.audio.playUIClick();
            game.requestUiAction('cityStateCallToArms', { actor: cityStateId });
            onRequestUiUpdate();
        },
        onPayExtortion: () => {
            game.audio.playUIClick();
            game.requestUiAction('payExtortionTribute');
            onRequestUiUpdate();
        },
        onRejectExtortion: () => {
            game.audio.playUIClick();
            game.requestUiAction('rejectExtortionTribute');
            onRequestUiUpdate();
        },
    });

    const strategicOpsHud = new StrategicOpsHUD(
        {
            onActivateOverdrive: () => {
                game.audio.playUIClick();
                game.requestUiAction('activatePowerOverdrive');
                onRequestUiUpdate();
            },
            onToggleSuperweaponTargeting: () => {
                game.audio.playUIClick();
                const localPlayer = game.localPlayerIndex ?? 0;
                if (game.superweaponManager.activeTargetingFaction === localPlayer) {
                    game.superweaponManager.cancelTargeting();
                } else {
                    game.superweaponManager.startTargeting(localPlayer);
                }
                onRequestUiUpdate();
            },
            onTriggerSatelliteSweep: () => {
                game.audio.playUIClick();
                const localPlayer = game.localPlayerIndex ?? 0;
                const enemyBase = localPlayer === 0
                    ? game.mapManager?.enemyBase
                    : game.mapManager?.playerBase;
                const scale = Math.max(0.1, game.camera.scale || 1);
                const viewCenterX = (win.innerWidth / 2 - game.camera.x) / scale;
                const viewCenterY = (win.innerHeight / 2 - game.camera.y) / scale;
                const targetX = enemyBase ? enemyBase.x : viewCenterX;
                const targetY = enemyBase ? enemyBase.y : viewCenterY;
                game.requestUiAction('triggerSatelliteScan', { x: targetX, y: targetY });
                onRequestUiUpdate();
            },
            onFocusPosition: (x, y) => {
                game.audio.playUIClick();
                focusCameraOn(x, y, 0x38bdf8, 1.8);
            },
        },
        hudOptions,
    );

    const strongholdCommandHud = new StrongholdCommandHUD(
        {
            onOpenCastleModal: () => {
                game.audio.playUIClick();
                openCastleModal();
            },
            onSetRationLevel: (level) => {
                game.audio.playUIClick();
                game.requestUiAction('setCastleRations', { value: level });
                onRequestUiUpdate();
            },
            onSetTaxRate: (rate) => {
                game.audio.playUIClick();
                game.requestUiAction('setCastleTaxRate', { value: rate });
                onRequestUiUpdate();
            },
            onHostRoyalFeast: () => {
                game.audio.playUIClick();
                game.requestUiAction('hostRoyalFeast');
                onRequestUiUpdate();
            },
            onToggleLockdown: (lock) => {
                game.audio.playUIClick();
                game.requestUiAction('strongholdLockdown', { value: lock ? 1 : 0 });
                onRequestUiUpdate();
            },
            onIgnitePitch: () => {
                game.audio.playUIClick();
                game.requestUiAction('igniteStrongholdPitch');
                onRequestUiUpdate();
            },
            onFocusPosition: (x, y) => {
                game.audio.playUIClick();
                focusCameraOn(x, y, 0xef4444, 2.0);
            },
        },
        hudOptions,
    );

    const celestialBoonHud = new CelestialBoonHUD(
        {
            onInvokeBlessing: () => {
                game.audio.playUIClick();
                game.requestUiAction('invokeFactionBlessing');
                onRequestUiUpdate();
            },
            onToggleWrathTargeting: () => {
                game.audio.playUIClick();
                game.interactionMode = game.interactionMode === 'InvokeCelestialWrath' ? 'Select' : 'InvokeCelestialWrath';
                onRequestUiUpdate();
            },
            onInvokeAstralOmen: () => {
                game.audio.playUIClick();
                game.requestUiAction('invokeAstralOmen');
                onRequestUiUpdate();
            },
            onInvokeBoonOffering: () => {
                game.audio.playUIClick();
                game.requestUiAction('invokeBoonOffering');
                onRequestUiUpdate();
            },
            onOpenBoonDraft: () => {
                game.audio.playUIClick();
                game.boonManager?.openDraft?.();
                onRequestUiUpdate();
            },
        },
        hudOptions,
    );

    const selectSingleEntityAndFocus = (entityId: number, x: number, y: number, pingColor = 0x38bdf8) => {
        const count = ActiveEntities.count;
        const dense = ActiveEntities.dense;
        for (let k = 0; k < count; k++) {
            const idx = dense[k];
            Selected[idx] = idx === entityId ? 1 : 0;
        }
        focusCameraOn(x, y, pingColor, 1.8);
    };

    const admiraltyCovertHud = new AdmiraltyCovertHUD(
        {
            onFleetBroadside: () => {
                game.audio.playUIClick();
                game.requestUiAction('fleetBroadsideSalvo');
                onRequestUiUpdate();
            },
            onFleetSonarSweep: () => {
                game.audio.playUIClick();
                game.requestUiAction('fleetSonarSweep');
                onRequestUiUpdate();
            },
            onCastFlagshipAbility: (flagshipId) => {
                game.audio.playUIClick();
                game.requestUiAction('castFlagshipAbility', { actor: flagshipId });
                onRequestUiUpdate();
            },
            onAerialBroadside: () => {
                game.audio.playUIClick();
                game.requestUiAction('aerialBroadsideBarrage');
                onRequestUiUpdate();
            },
            onAerialParatroopDrop: () => {
                game.audio.playUIClick();
                game.requestUiAction('aerialParatrooperDrop');
                onRequestUiUpdate();
            },
            onSetBorersBurrowed: (burrowed) => {
                game.audio.playUIClick();
                game.requestUiAction('setAllBorersBurrowed', { value: burrowed ? 1 : 0 });
                onRequestUiUpdate();
            },
            onTriggerSeismicFissures: () => {
                game.audio.playUIClick();
                game.requestUiAction('triggerAllSeismicFissures');
                onRequestUiUpdate();
            },
            onEmergeAllTubes: () => {
                game.audio.playUIClick();
                game.requestUiAction('emergeAllTransitTubes');
                onRequestUiUpdate();
            },
            onSetInfiltratorsDisguised: (disguised) => {
                game.audio.playUIClick();
                game.requestUiAction('setAllInfiltratorsDisguise', { value: disguised ? 1 : 0 });
                onRequestUiUpdate();
            },
            onExecuteOpportunisticSpyOps: () => {
                game.audio.playUIClick();
                game.requestUiAction('executeOpportunisticSpyOps');
                onRequestUiUpdate();
            },
            onResearchEspionageTech: (techId) => {
                game.audio.playUIClick();
                game.requestUiAction('researchEspionageTech', { param: techId });
                onRequestUiUpdate();
            },
            onFocusEntity: (entityId, x, y) => {
                game.audio.playUIClick();
                selectSingleEntityAndFocus(entityId, x, y, 0x38bdf8);
                onRequestUiUpdate();
            },
            onFocusPosition: (x, y, colorHex) => {
                game.audio.playUIClick();
                focusCameraOn(x, y, colorHex ?? 0x38bdf8, 1.8);
                onRequestUiUpdate();
            },
        },
        hudOptions,
    );

    const achievementManager = deps.achievementManager ?? new AchievementManager();
    const achievementToastHud = new AchievementToastHUD({
        ...(hudOptions ?? {}),
        onShow: (achievement) => {
            game.audio?.playAchievementChime?.(achievement.tier);
        },
        onSelect: deps.openHallOfValorModal
            ? (achievement) => {
                game.audio?.playUIClick?.();
                deps.openHallOfValorModal?.(achievement.id);
            }
            : undefined,
    });
    const unsubscribeAchievements = achievementManager.onUnlock((achievement) => {
        achievementToastHud.push(achievement);
    });

    // --- Dynamic Music Engine Top-Bar Widget ---
    const musicIntensityPill = doc?.getElementById('music-intensity-pill') ?? null;
    const musicPillIcon = doc?.getElementById('music-pill-icon') ?? null;
    const musicPillText = doc?.getElementById('music-pill-text') ?? null;
    const musicPillBars = doc?.getElementById('music-pill-bars') ?? null;

    function updateMusicPillUI(): void {
        if (!musicIntensityPill) return;
        const audio = game.audio;
        const isMuted = audio.isMusicMuted;
        const level = audio.currentIntensityLevel;

        if (isMuted) {
            if (musicPillIcon) musicPillIcon.textContent = '🔇';
            if (musicPillText) {
                musicPillText.textContent = 'Muted';
                musicPillText.style.color = '#94a3b8';
            }
            musicIntensityPill.style.borderColor = '#475569';
            if (musicPillBars) musicPillBars.style.display = 'none';
            return;
        }

        if (musicPillBars) {
            musicPillBars.style.display = 'flex';
            const now = performance.now() * 0.008;
            const spans = musicPillBars.querySelectorAll('span');
            if (spans.length >= 3) {
                const h1 = 4 + Math.sin(now) * 3 + (level !== 'Calm' ? 3 : 0);
                const h2 = 6 + Math.cos(now * 1.3) * 4 + (level === 'War' || level === 'Crisis' ? 4 : 0);
                const h3 = 5 + Math.sin(now * 0.9) * 3 + (level === 'Crisis' ? 5 : 0);
                spans[0].style.height = `${Math.max(2, Math.min(12, h1))}px`;
                spans[1].style.height = `${Math.max(2, Math.min(12, h2))}px`;
                spans[2].style.height = `${Math.max(2, Math.min(12, h3))}px`;

                const barColor = level === 'Crisis' ? '#ef4444' : level === 'War' ? '#f97316' : level === 'Skirmish' ? '#facc15' : '#38bdf8';
                spans[0].style.backgroundColor = barColor;
                spans[1].style.backgroundColor = barColor;
                spans[2].style.backgroundColor = barColor;
            }
        }

        if (level === 'Crisis') {
            if (musicPillIcon) musicPillIcon.textContent = '🚨';
            if (musicPillText) {
                musicPillText.textContent = 'Crisis!';
                musicPillText.style.color = '#ef4444';
            }
            musicIntensityPill.style.borderColor = '#ef4444';
        } else if (level === 'War') {
            if (musicPillIcon) musicPillIcon.textContent = '🔥';
            if (musicPillText) {
                musicPillText.textContent = 'War Clash';
                musicPillText.style.color = '#f97316';
            }
            musicIntensityPill.style.borderColor = '#f97316';
        } else if (level === 'Skirmish') {
            if (musicPillIcon) musicPillIcon.textContent = '⚔️';
            if (musicPillText) {
                musicPillText.textContent = 'Skirmish';
                musicPillText.style.color = '#facc15';
            }
            musicIntensityPill.style.borderColor = '#facc15';
        } else {
            if (musicPillIcon) musicPillIcon.textContent = '🎵';
            if (musicPillText) {
                musicPillText.textContent = 'Calm';
                musicPillText.style.color = '#38bdf8';
            }
            musicIntensityPill.style.borderColor = '#38bdf8';
        }
    }

    if (musicIntensityPill) {
        musicIntensityPill.addEventListener('click', () => {
            game.audio.playUIClick();
            game.audio.toggleMusicMute();
            updateMusicPillUI();
        });
    }

    // --- Custom Arcade Tower Defense Top-Bar Widget ---
    const tdArcadeTopbar = doc?.getElementById('td-arcade-topbar') ?? null;
    const tdWaveNum = doc?.getElementById('td-wave-num') ?? null;
    const tdLivesNum = doc?.getElementById('td-lives-num') ?? null;
    const tdTimerNum = doc?.getElementById('td-timer-num') ?? null;
    const tdNextType = doc?.getElementById('td-next-type') ?? null;
    const tdSendEarlyBtn = doc?.getElementById('td-send-early-btn') ?? null;

    if (tdSendEarlyBtn) {
        tdSendEarlyBtn.addEventListener('click', () => {
            game.tdManager.sendNextWaveEarly();
        });
    }

    function updateTDTopBar(): void {
        if (!tdArcadeTopbar) return;

        if (TowerDefenseState.isTDMode) {
            tdArcadeTopbar.classList.remove('hidden');
            if (tdWaveNum) tdWaveNum.textContent = `${TowerDefenseState.currentWave}/${TowerDefenseState.maxWaves}`;
            if (tdLivesNum) tdLivesNum.textContent = `${TowerDefenseState.lives}/${TowerDefenseState.maxLives}`;
            if (tdTimerNum) tdTimerNum.textContent = `${Math.ceil(TowerDefenseState.waveTimer)}s`;

            if (tdNextType) {
                const nextIdx = TowerDefenseState.currentWave;
                if (nextIdx < TD_WAVES.length) {
                    const nw = TD_WAVES[nextIdx];
                    tdNextType.textContent = nw.name;
                } else {
                    tdNextType.textContent = 'Final Victory!';
                }
            }
        } else {
            tdArcadeTopbar.classList.add('hidden');
        }
    }

    // --- Superweapon Top-Bar Widget ---
    const superweaponTopbarWidget = doc?.getElementById('superweapon-topbar-widget') ?? null;
    const superweaponHudTitle = doc?.getElementById('superweapon-hud-title') ?? null;
    const superweaponHudTimer = doc?.getElementById('superweapon-hud-timer') ?? null;
    const superweaponLaunchBtn = (doc?.getElementById('superweapon-launch-btn') as HTMLButtonElement | null) ?? null;

    if (superweaponLaunchBtn) {
        superweaponLaunchBtn.addEventListener('click', () => {
            game.superweaponManager.startTargeting(game.localPlayerIndex);
        });
    }

    function updateSuperweaponTopBar(): void {
        if (!superweaponTopbarWidget) return;

        const sid = SuperweaponState.structureEntityId[game.localPlayerIndex];
        if (sid !== -1) {
            superweaponTopbarWidget.classList.remove('hidden');
            const sType = SuperweaponState.superweaponType[game.localPlayerIndex];
            const def = SUPERWEAPON_DATABASE[sType];

            if (superweaponHudTitle && def) {
                superweaponHudTitle.textContent = `☢️ ${def.name.toUpperCase()}`;
            }

            if (SuperweaponState.isReady[game.localPlayerIndex] === 1) {
                if (superweaponHudTimer) superweaponHudTimer.textContent = 'READY TO LAUNCH!';
                if (superweaponLaunchBtn) {
                    superweaponLaunchBtn.disabled = false;
                    superweaponLaunchBtn.style.background = '#dc2626';
                    superweaponLaunchBtn.style.borderColor = '#f87171';
                    superweaponLaunchBtn.style.cursor = 'pointer';
                }
            } else {
                const timer = SuperweaponState.chargeTimer[game.localPlayerIndex];
                const mins = Math.floor(timer / 60);
                const secs = Math.floor(timer % 60);
                if (superweaponHudTimer) {
                    superweaponHudTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                }
                if (superweaponLaunchBtn) {
                    superweaponLaunchBtn.disabled = true;
                    superweaponLaunchBtn.style.background = '#450a0a';
                    superweaponLaunchBtn.style.borderColor = '#7f1d1d';
                    superweaponLaunchBtn.style.cursor = 'not-allowed';
                }
            }
        } else {
            superweaponTopbarWidget.classList.add('hidden');
        }
    }

    function hideFloatingHuds(): void {
        weatherForecastStripHud.setVisible(false);
        heroCommandBarHud.setVisible(false);
        dynasticEconomyHud.setVisible(false);
        strategicOpsHud.setVisible(false);
        strongholdCommandHud.setVisible(false);
        celestialBoonHud.setVisible(false);
        admiraltyCovertHud.setVisible(false);
        achievementToastHud.clear();
        achievementToastHud.setVisible(false);
    }

    function updateFloatingHuds(showActiveMatchHuds: boolean): void {
        weatherForecastStripHud.setVisible(showActiveMatchHuds);
        heroCommandBarHud.setVisible(showActiveMatchHuds);
        dynasticEconomyHud.setVisible(showActiveMatchHuds);
        strategicOpsHud.setVisible(showActiveMatchHuds);
        strongholdCommandHud.setVisible(showActiveMatchHuds);
        celestialBoonHud.setVisible(showActiveMatchHuds);
        admiraltyCovertHud.setVisible(showActiveMatchHuds);
        achievementToastHud.setVisible(showActiveMatchHuds);

        if (!showActiveMatchHuds) return;

        weatherForecastStripHud.update(collectWeatherForecastStripSnapshot(game));
        heroCommandBarHud.update(game);
        dynasticEconomyHud.update(game);
        strategicOpsHud.update(game);
        strongholdCommandHud.update(game);
        celestialBoonHud.update(game);
        admiraltyCovertHud.update(game);
        achievementManager.evaluate(game);
    }

    function destroy(): void {
        unsubscribeAchievements();
        weatherForecastStripHud.destroy();
        heroCommandBarHud.destroy();
        dynasticEconomyHud.destroy();
        strategicOpsHud.destroy();
        strongholdCommandHud.destroy();
        celestialBoonHud.destroy();
        admiraltyCovertHud.destroy();
        achievementToastHud.destroy();
    }

    return {
        huds: {
            weatherForecastStripHud,
            heroCommandBarHud,
            dynasticEconomyHud,
            strategicOpsHud,
            strongholdCommandHud,
            celestialBoonHud,
            admiraltyCovertHud,
            achievementToastHud,
        },
        achievementManager,
        hideFloatingHuds,
        updateFloatingHuds,
        updateMusicPillUI,
        updateTDTopBar,
        updateSuperweaponTopBar,
        destroy,
    };
}
