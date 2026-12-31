import { simulationRandom } from '../core/DeterministicRandom';
import {
    ActiveSatchelCharges,
    AerialState,
    CityStates,
    Combat,
    ComponentMask,
    EarthShakerState,
    EspionageState,
    Faction,
    Flying,
    GlobalCelestialState,
    GlobalEspionageTech,
    GroundItems,
    MajorDiplomacy,
    Masks,
    OutpostState,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    TransitTubeGarrison,
    TunnelBorerState,
    UnitLayer,
    UnitStance,
    UnitType,
    WorkerState,
    WorldBossState,
    snapshotActiveEntities,
} from '../ecs/Components';
import { isTownHall } from '../ecs/structureTypes';
import { beginConstruction } from '../economy/Construction';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import { materialize } from '../economy/Materialize';
import type { Game } from '../Game';

export interface AISpecializedStrategyContext {
    game: Game;
    isPlayerSide: boolean;
    myFactionId: number;
    enemyFactionId: number;
    myFactionName: string;
    currentWave: number;
    aiState: 'Gathering' | 'Attacking';
    mainSquadId: number;
    flankSquadId: number;
    myBase: { x: number; y: number };
    theirBase: { x: number; y: number };
    getGold: () => number;
    setGold: (v: number) => void;
    getWood: () => number;
    setWood: (v: number) => void;
    getStone: () => number;
    setStone: (v: number) => void;
    getWaveTimer: () => number;
    setWaveTimer: (v: number) => void;
    routeMainSquad: (col: number, row: number) => void;
    routeFlankSquad: (col: number, row: number) => void;
}

export function runAICreepingAndSpecializedStrategies(ctx: AISpecializedStrategyContext): void {
    updateAICreepingAndBossContestPass(ctx);
    updateDivinePantheonStrategy(ctx);
    updateSiegeTerrainTactics(ctx);
    updateFactionDoctrineStrategy(ctx);
    updateAerialWarfareStrategy(ctx);
    updateSeasonalCelestialStrategy(ctx);
    updateSubterraneanSiegeStrategy(ctx);
    updateEspionageStrategy(ctx);
    updateDiplomacyAndCityStateStrategy(ctx);
    updateWorldBossRaidStrategy(ctx);
}

function updateAICreepingAndBossContestPass(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    if (!game.heroManager) return;
    const aiHeroes = game.heroManager.getHeroesByFaction(ctx.myFactionId);
    if (aiHeroes.length === 0) return;
    const heroId = aiHeroes[0];

    // 1. Healing potion usage when HP < 35%
    if (Combat.hp[heroId] < Combat.maxHp[heroId] * 0.35) {
        const inv = game.heroManager.getInventory(heroId);
        const potIdx = inv.findIndex((s: any) => s && (s.itemId === 'potion_health' || s.itemId === 'scroll_healing'));
        if (potIdx !== -1) {
            game.heroManager.useItem(heroId, potIdx);
        }
    }

    // 2. Pickup nearby ground items within 140px
    for (const gItem of GroundItems) {
        const distSq = (Transform.x[heroId] - gItem.x) ** 2 + (Transform.y[heroId] - gItem.y) ** 2;
        if (distSq < 140 * 140) {
            Transform.x[heroId] += (gItem.x - Transform.x[heroId]) * 0.1;
            Transform.y[heroId] += (gItem.y - Transform.y[heroId]) * 0.1;
            break;
        }
    }

    // 3. Boss Raid Contesting
    let bossToContest = -1;
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 2 && (UnitType[i] === 92 || UnitType[i] === 93 || UnitType[i] === 94)) {
            if (Combat.hp[i] < Combat.maxHp[i] * 0.85) {
                const pNeighbors = game.grid.query(Transform.x[i], Transform.y[i], 350);
                const playerNearby = pNeighbors.some((n) => Faction[n] === ctx.enemyFactionId);
                if (playerNearby) {
                    bossToContest = i;
                    break;
                }
            }
        }
    }

    if (bossToContest !== -1) {
        const bx = Transform.x[bossToContest];
        const by = Transform.y[bossToContest];
        SquadTargetX[ctx.mainSquadId] = bx;
        SquadTargetY[ctx.mainSquadId] = by;
        const bCol = Math.max(0, Math.min(game.cols - 1, Math.floor(bx / 20)));
        const bRow = Math.max(0, Math.min(game.rows - 1, Math.floor(by / 20)));
        ctx.routeMainSquad(bCol, bRow);
        return;
    }

    // 4. Early-game creep camp clearing (Waves 0-2 during gathering phase)
    if (ctx.aiState === 'Gathering' && ctx.currentWave <= 2) {
        let closestCamp = -1;
        let closestDistSq = Infinity;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Faction[i] === 2 && Combat.hp[i] > 0) {
                if (UnitType[i] >= 83 && UnitType[i] <= 88) {
                    const dSq = (Transform.x[i] - ctx.myBase.x) ** 2 + (Transform.y[i] - ctx.myBase.y) ** 2;
                    if (dSq < closestDistSq) {
                        closestDistSq = dSq;
                        closestCamp = i;
                    }
                }
            }
        }

        if (closestCamp !== -1 && closestDistSq < 1200 * 1200) {
            const cx = Transform.x[closestCamp];
            const cy = Transform.y[closestCamp];
            SquadTargetX[ctx.mainSquadId] = cx;
            SquadTargetY[ctx.mainSquadId] = cy;
            const cCol = Math.max(0, Math.min(game.cols - 1, Math.floor(cx / 20)));
            const cRow = Math.max(0, Math.min(game.rows - 1, Math.floor(cy / 20)));
            ctx.routeMainSquad(cCol, cRow);
        }
    }

    // 5. Outpost Contesting & Capture
    let outpostToCapture = -1;
    let minOutpostDistSq = Infinity;
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Combat) !== 0 && UnitType[i] === 106 && Combat.hp[i] > 0) {
            if (OutpostState.controllingFaction[i] !== ctx.myFactionId) {
                const dSq = (Transform.x[i] - ctx.myBase.x) ** 2 + (Transform.y[i] - ctx.myBase.y) ** 2;
                if (dSq < minOutpostDistSq) {
                    minOutpostDistSq = dSq;
                    outpostToCapture = i;
                }
            }
        }
    }
    if (outpostToCapture !== -1 && ctx.aiState === 'Gathering' && simulationRandom() < 0.25) {
        const ox = Transform.x[outpostToCapture];
        const oy = Transform.y[outpostToCapture];
        SquadTargetX[ctx.flankSquadId] = ox;
        SquadTargetY[ctx.flankSquadId] = oy;
        const oCol = Math.max(0, Math.min(game.cols - 1, Math.floor(ox / 20)));
        const oRow = Math.max(0, Math.min(game.rows - 1, Math.floor(oy / 20)));
        ctx.routeFlankSquad(oCol, oRow);
    }

    // 6. Subterranean Underdark Cavern Flanking & Cave Portal Usage
    if (ctx.aiState === 'Attacking' && simulationRandom() < 0.35) {
        let nearestPortal = -1;
        let minPortalDist = Infinity;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Transform) !== 0 && (UnitType[i] === 118 || UnitType[i] === 119) && UnitLayer[i] === 0) {
                const dSq = (Transform.x[i] - ctx.myBase.x) ** 2 + (Transform.y[i] - ctx.myBase.y) ** 2;
                if (dSq < minPortalDist) {
                    minPortalDist = dSq;
                    nearestPortal = i;
                }
            }
        }

        if (nearestPortal !== -1) {
            const px = Transform.x[nearestPortal];
            const py = Transform.y[nearestPortal];
            SquadTargetX[ctx.flankSquadId] = px;
            SquadTargetY[ctx.flankSquadId] = py;
            const pCol = Math.max(0, Math.min(game.cols - 1, Math.floor(px / 20)));
            const pRow = Math.max(0, Math.min(game.rows - 1, Math.floor(py / 20)));
            ctx.routeFlankSquad(pCol, pRow);
        }
    }
}

function updateDivinePantheonStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const aiFavor = game.aiFavor;
    const targetFac = ctx.enemyFactionId;

    let prayingCount = 0;
    let idleWorker = -1;
    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === ctx.myFactionId && UnitType[i] === 1 && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
            if (WorkerState[i] === 10) prayingCount++;
            else if (WorkerState[i] === 0 || WorkerState[i] === 1) idleWorker = i;
        }
    }
    if (prayingCount < 2 && idleWorker !== -1 && simulationRandom() < 0.2) {
        WorkerState[idleWorker] = 10;
    }

    if (aiFavor >= 500) {
        let hasAvatar = false;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && UnitType[i] >= 124 && UnitType[i] <= 127 && Combat.hp[i] > 0) {
                hasAvatar = true;
                break;
            }
        }
        if (!hasAvatar && (ctx.aiState === 'Attacking' || simulationRandom() < 0.5)) {
            game.combatManager.summonDivineAvatar(ctx.myFactionId, ctx.myBase.x + 30, ctx.myBase.y + 30);
            return;
        }
    }

    if (aiFavor >= 250 && simulationRandom() < 0.15) {
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === targetFac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) {
                const tx = Transform.x[i];
                const ty = Transform.y[i];
                const nearbyEnemies = game.grid.query(tx, ty, 150);
                let count = 0;
                for (const n of nearbyEnemies) {
                    if (Faction[n] === targetFac && (Masks[n] & ComponentMask.Combat) !== 0 && Combat.hp[n] > 0) count++;
                }
                if (count >= 3) {
                    game.combatManager.invokeCelestialWrath(ctx.myFactionId, tx, ty);
                    return;
                }
            }
        }
    }

    if (aiFavor >= 100 && ctx.aiState === 'Attacking' && simulationRandom() < 0.1) {
        game.combatManager.invokeDivineBlessing(ctx.myFactionId);
    }
}

function updateSiegeTerrainTactics(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;

    if (ctx.aiState === 'Gathering' && ctx.getGold() >= 200 && ctx.getWood() >= 150) {
        let enemyHasWalls = false;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === targetFac && UnitType[i] === 11 && Combat.hp[i] > 0) {
                enemyHasWalls = true;
                break;
            }
        }
        let mySiegeTowerCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && UnitType[i] === 128 && Combat.hp[i] > 0) mySiegeTowerCount++;
        }
        if (enemyHasWalls && mySiegeTowerCount === 0 && simulationRandom() < 0.25) {
            ctx.setGold(ctx.getGold() - 200);
            ctx.setWood(ctx.getWood() - 150);
            materialize(game.combatManager.spawnSiegeTower(ctx.myFactionId, ctx.myBase.x + 40, ctx.myBase.y + 40), 'eliteUnit');
        }
    }

    if (ctx.aiState === 'Attacking' && simulationRandom() < 0.2) {
        for (const i of snapshotActiveEntities()) {
            if (UnitType[i] === 130 && Combat.hp[i] > 0) {
                const cx = Transform.x[i];
                const cy = Transform.y[i];
                SquadTargetX[ctx.flankSquadId] = cx;
                SquadTargetY[ctx.flankSquadId] = cy;
                const cCol = Math.max(0, Math.min(game.cols - 1, Math.floor(cx / 20)));
                const cRow = Math.max(0, Math.min(game.rows - 1, Math.floor(cy / 20)));
                ctx.routeFlankSquad(cCol, cRow);
                break;
            }
        }
    }
}

function updateFactionDoctrineStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const facName = ctx.myFactionName;
    const currentDoctrine = ctx.isPlayerSide ? game.playerDoctrine : game.aiDoctrine;
    const currentTier = game.getTownHallTier(ctx.myFactionId);

    if (currentTier >= 2 && !currentDoctrine) {
        let chosen = '';
        const targetFac = ctx.enemyFactionId;
        const enemyFacName = ctx.isPlayerSide ? game.aiFaction : game.playerFaction;

        if (facName === 'Humans') {
            chosen = (enemyFacName === 'Undead' || enemyFacName === 'Orcs') ? 'ScarletCrusade' : 'KirinTor';
        } else if (facName === 'Orcs') {
            let enemyHasWalls = false;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === targetFac && UnitType[i] === 11 && Combat.hp[i] > 0) { enemyHasWalls = true; break; }
            }
            chosen = enemyHasWalls ? 'IronHorde' : 'Shadowmoon';
        } else if (facName === 'Undead') {
            let enemyCount = 0;
            for (const i of snapshotActiveEntities()) {
                if (Faction[i] === targetFac && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0) enemyCount++;
            }
            chosen = enemyCount >= 6 ? 'CultOfTheDamned' : 'DreadlordCovenant';
        } else if (facName === 'NightElves') {
            chosen = simulationRandom() < 0.5 ? 'DruidicConclave' : 'ShadowWardens';
        }

        if (chosen) {
            game.consecrateDoctrine(ctx.myFactionId, chosen);
        }
    }

    if (currentDoctrine && ctx.aiState === 'Gathering' && ctx.getGold() >= 200 && ctx.getWood() >= 60 && simulationRandom() < 0.3) {
        let eliteCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && UnitType[i] >= 131 && UnitType[i] <= 138 && Combat.hp[i] > 0) eliteCount++;
        }
        if (eliteCount < 3) {
            ctx.setGold(ctx.getGold() - 180);
            ctx.setWood(ctx.getWood() - 50);
            const bx = ctx.myBase.x + (simulationRandom() - 0.5) * 50;
            const by = ctx.myBase.y + (simulationRandom() - 0.5) * 50;

            if (currentDoctrine === 'ScarletCrusade') materialize(game.combatManager.spawnScarletInquisitor(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'KirinTor') materialize(game.combatManager.spawnArcaneGolem(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'IronHorde') materialize(game.combatManager.spawnIronJuggernaut(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'Shadowmoon') materialize(game.combatManager.spawnVoidSoulEater(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'CultOfTheDamned') materialize(game.combatManager.spawnPlagueFleshhulk(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'DreadlordCovenant') materialize(game.combatManager.spawnDreadKnight(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'DruidicConclave') materialize(game.combatManager.spawnDruidOfTheWild(ctx.myFactionId, bx, by), 'eliteUnit');
            else if (currentDoctrine === 'ShadowWardens') materialize(game.combatManager.spawnShadowWarden(ctx.myFactionId, bx, by), 'eliteUnit');
        }
    }
}

function updateAerialWarfareStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;
    const currentTier = game.getTownHallTier(ctx.myFactionId);

    let enemyFlyerCount = 0;
    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === targetFac && Flying[i] === 1 && Combat.hp[i] > 0) {
            enemyFlyerCount++;
        }
    }

    if (enemyFlyerCount >= 2 && ctx.getGold() >= 120 && ctx.getWood() >= 80) {
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && (UnitType[i] === 4 || UnitType[i] === 45) && Combat.hp[i] > 0) {
                ctx.setGold(ctx.getGold() - 120);
                ctx.setWood(ctx.getWood() - 80);
                game.combatManager.upgradeTowerToFlak(i);
                break;
            }
        }
    }

    if (currentTier >= 3 && ctx.getGold() >= 300 && ctx.getWood() >= 250 && ctx.getStone() >= 100) {
        let myCitadelCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && UnitType[i] === 139 && Combat.hp[i] > 0) {
                myCitadelCount++;
            }
        }
        if (myCitadelCount === 0) {
            ctx.setGold(ctx.getGold() - 300);
            ctx.setWood(ctx.getWood() - 250);
            ctx.setStone(ctx.getStone() - 100);
            materialize(game.combatManager.spawnSkyCitadel(ctx.myFactionId, ctx.myBase.x + 50, ctx.myBase.y + 50), 'eliteUnit');
        }
    }

    if (currentTier >= 2 && ctx.getGold() >= 180 && ctx.getWood() >= 140 && ctx.aiState === 'Gathering' && simulationRandom() < 0.25) {
        let bomberCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && UnitType[i] === 140 && Combat.hp[i] > 0) {
                bomberCount++;
            }
        }
        if (bomberCount < 2) {
            ctx.setGold(ctx.getGold() - 180);
            ctx.setWood(ctx.getWood() - 140);
            materialize(game.combatManager.spawnCarpetBomber(ctx.myFactionId, ctx.myBase.x + 30, ctx.myBase.y + 30), 'eliteUnit');
        }
    }

    if (ctx.aiState === 'Attacking') {
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && Combat.hp[i] > 0) {
                if (UnitType[i] === 140 && AerialState.isBombingRun[i] === 0) {
                    const targetX = ctx.theirBase.x + (simulationRandom() - 0.5) * 100;
                    const targetY = ctx.theirBase.y + (simulationRandom() - 0.5) * 100;
                    game.combatManager.initiateBombingRun(i, targetX, targetY);
                } else if (UnitType[i] === 139 && AerialState.paratrooperCooldown[i] <= 0) {
                    const dropX = ctx.theirBase.x + (simulationRandom() - 0.5) * 120;
                    const dropY = ctx.theirBase.y + (simulationRandom() - 0.5) * 120;
                    game.combatManager.launchParatrooperDrop(i, dropX, dropY);
                }
            }
        }
    }
}

function updateSeasonalCelestialStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const isNight = !GlobalCelestialState.isDay;
    const curEvent = GlobalCelestialState.currentEvent;
    const curSeason = GlobalCelestialState.currentSeason;
    const isUndead = ctx.myFactionName === 'Undead';
    const isNightElves = ctx.myFactionName === 'NightElves';

    if ((isUndead && isNight) || curEvent === 'BloodMoon') {
        if (ctx.aiState === 'Gathering' && ctx.getWaveTimer() > 10) {
            ctx.setWaveTimer(Math.min(ctx.getWaveTimer(), 5));
        }
    }

    if ((curSeason === 'Winter' || game.weatherManager?.currentWeather === 'Blizzard') && game.mapManager?.isWaterFrozen) {
        const flankX = (ctx.theirBase.x + ctx.myBase.x) / 2;
        const flankY = ctx.theirBase.y < ctx.myBase.y ? ctx.theirBase.y + 120 : ctx.theirBase.y - 120;
        SquadTargetX[ctx.flankSquadId] = flankX;
        SquadTargetY[ctx.flankSquadId] = flankY;
    }

    if (isNightElves && isNight) {
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && Combat.hp[i] > 0 && Squad[i] === ctx.flankSquadId) {
                UnitStance[i] = 1;
            }
        }
    }
}

function updateSubterraneanSiegeStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;
    const currentTier = game.getTownHallTier(ctx.myFactionId);

    let enemyHasWalls = false;
    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === targetFac && (UnitType[i] === 11 || UnitType[i] === 32) && Combat.hp[i] > 0) {
            enemyHasWalls = true;
            break;
        }
    }

    if (enemyHasWalls && ctx.aiState === 'Gathering' && currentTier >= 2) {
        let borerCount = 0;
        let shakerCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && Combat.hp[i] > 0) {
                if (UnitType[i] === 143) borerCount++;
                if (UnitType[i] === 144) shakerCount++;
            }
        }

        if (borerCount < 1 && ctx.getGold() >= 220 && ctx.getWood() >= 160 && ctx.getStone() >= 80) {
            ctx.setGold(ctx.getGold() - 220);
            ctx.setWood(ctx.getWood() - 160);
            ctx.setStone(ctx.getStone() - 80);
            materialize(game.combatManager.spawnTunnelBorer(ctx.myFactionId, ctx.myBase.x + 30, ctx.myBase.y + 30), 'eliteUnit');
        } else if (shakerCount < 1 && ctx.getGold() >= 300 && ctx.getStone() >= 150) {
            ctx.setGold(ctx.getGold() - 300);
            ctx.setStone(ctx.getStone() - 150);
            materialize(game.combatManager.spawnEarthShaker(ctx.myFactionId, ctx.myBase.x + 40, ctx.myBase.y + 40), 'eliteUnit');
        }
    }

    let homeTubeId = -1;
    let forwardTubeId = -1;

    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === ctx.myFactionId && Combat.hp[i] > 0) {
            if (UnitType[i] === 143) {
                const distToEnemy = Math.hypot(Transform.x[i] - ctx.theirBase.x, Transform.y[i] - ctx.theirBase.y);
                if (TunnelBorerState.isBurrowed[i] === 0 && distToEnemy > 350) {
                    game.combatManager.toggleBorerBurrow(i);
                }
                if (distToEnemy <= 320 && TunnelBorerState.tubeCooldown[i] <= 0 && ctx.getGold() >= 100 && ctx.getStone() >= 50) {
                    game.combatManager.excavateTransitTube(i);
                }
            }

            if (UnitType[i] === 145) {
                const distHome = Math.hypot(Transform.x[i] - ctx.myBase.x, Transform.y[i] - ctx.myBase.y);
                if (distHome < 300) homeTubeId = i;
                else forwardTubeId = i;
            }

            if (UnitType[i] === 144 && EarthShakerState.fissureCooldown[i] <= 0) {
                const nearbyEnemies = game.grid.query(Transform.x[i], Transform.y[i], 160);
                const hasValidTarget = nearbyEnemies.some((e) => Faction[e] === targetFac && Combat.hp[e] > 0);
                if (hasValidTarget) {
                    game.combatManager.triggerSeismicFissure(i);
                }
            }
        }
    }

    if (homeTubeId !== -1) {
        const passengers = TransitTubeGarrison[homeTubeId];
        if (passengers && passengers.length < 6) {
            const nearbyTroops = game.grid.query(Transform.x[homeTubeId], Transform.y[homeTubeId], 180);
            for (const t of nearbyTroops) {
                if (Faction[t] === ctx.myFactionId && (Masks[t] & ComponentMask.Combat) !== 0 && Combat.hp[t] > 0 && UnitType[t] !== 1 && UnitType[t] !== 143 && UnitType[t] !== 144 && UnitType[t] !== 145) {
                    game.combatManager.garrisonIntoTube(homeTubeId, t);
                    if (TransitTubeGarrison[homeTubeId].length >= 6) break;
                }
            }
        }
    }

    if (forwardTubeId !== -1 && homeTubeId !== -1) {
        const pCount = TransitTubeGarrison[homeTubeId]?.length || 0;
        if (pCount >= 3 || ctx.aiState === 'Attacking') {
            game.combatManager.emergeFromTube(forwardTubeId);
        }
    }
}

function updateEspionageStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;
    const currentTier = game.getTownHallTier(ctx.myFactionId);

    let shadowGuildCount = 0;
    let shadowGuildId = -1;
    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === ctx.myFactionId && UnitType[i] === 148 && Combat.hp[i] > 0) {
            shadowGuildCount++;
            shadowGuildId = i;
        }
    }

    if (currentTier >= 2 && shadowGuildCount === 0 && ctx.getGold() >= 150 && ctx.getWood() >= 100 && ctx.getStone() >= 50) {
        ctx.setGold(ctx.getGold() - 150);
        ctx.setWood(ctx.getWood() - 100);
        ctx.setStone(ctx.getStone() - 50);
        const gx = ctx.myBase.x + (simulationRandom() - 0.5) * 80;
        const gy = ctx.myBase.y + 40;
        beginConstruction(game.combatManager.spawnShadowGuild(ctx.myFactionId, gx, gy), buildTimeSeconds('ShadowGuild'), true);
    }

    if (shadowGuildCount > 0 && ctx.aiState === 'Gathering') {
        let infiltratorCount = 0;
        let saboteurCount = 0;
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && Combat.hp[i] > 0) {
                if (UnitType[i] === 146) infiltratorCount++;
                if (UnitType[i] === 147) saboteurCount++;
            }
        }

        if (infiltratorCount < 2 && ctx.getGold() >= 150 && ctx.getWood() >= 50) {
            ctx.setGold(ctx.getGold() - 150);
            ctx.setWood(ctx.getWood() - 50);
            materialize(game.combatManager.spawnShadowInfiltrator(ctx.myFactionId, Transform.x[shadowGuildId] + 20, Transform.y[shadowGuildId] + 20), 'hiredUnit');
        } else if (saboteurCount < 1 && ctx.getGold() >= 180 && ctx.getWood() >= 80 && ctx.getStone() >= 40) {
            ctx.setGold(ctx.getGold() - 180);
            ctx.setWood(ctx.getWood() - 80);
            ctx.setStone(ctx.getStone() - 40);
            materialize(game.combatManager.spawnMasterSaboteur(ctx.myFactionId, Transform.x[shadowGuildId] - 20, Transform.y[shadowGuildId] + 20), 'hiredUnit');
        }

        const aiTech = ctx.isPlayerSide ? GlobalEspionageTech.player : GlobalEspionageTech.ai;
        if (!aiTech.deepCover && ctx.getGold() >= 150 && ctx.getWood() >= 100) {
            game.combatManager.researchEspionageTech('deepCover', ctx.myFactionId);
        } else if (!aiTech.shrapnelSatchels && ctx.getGold() >= 200 && ctx.getStone() >= 120) {
            game.combatManager.researchEspionageTech('shrapnelSatchels', ctx.myFactionId);
        } else if (!aiTech.nightshadeToxins && ctx.getGold() >= 180 && ctx.getWood() >= 100) {
            game.combatManager.researchEspionageTech('nightshadeToxins', ctx.myFactionId);
        } else if (!aiTech.spyNetwork && ctx.getGold() >= 250 && ctx.getWood() >= 150 && ctx.getStone() >= 50) {
            game.combatManager.researchEspionageTech('spyNetwork', ctx.myFactionId);
        }
    }

    for (const i of snapshotActiveEntities()) {
        if (Faction[i] === ctx.myFactionId && UnitType[i] === 146 && Combat.hp[i] > 0) {
            if (EspionageState.isDisguised[i] === 0 && Combat.attackCooldown[i] <= 0) {
                game.combatManager.toggleWorkerDisguise(i);
            }

            const distToEnemy = Math.hypot(Transform.x[i] - ctx.theirBase.x, Transform.y[i] - ctx.theirBase.y);
            if (distToEnemy > 80) {
                const step = 45 * 0.05;
                const angle = Math.atan2(ctx.theirBase.y - Transform.y[i], ctx.theirBase.x - Transform.x[i]);
                Transform.x[i] += Math.cos(angle) * step;
                Transform.y[i] += Math.sin(angle) * step;
            }

            for (const e of snapshotActiveEntities()) {
                if (Faction[e] === targetFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                    const ut = UnitType[e];
                    const dSq = (Transform.x[e] - Transform.x[i]) ** 2 + (Transform.y[e] - Transform.y[i]) ** 2;
                    if (dSq <= 90 * 90 && isTownHall(ut)) {
                        if (EspionageState.goldSiphonCooldown[i] <= 0) {
                            game.combatManager.siphonGoldVault(i, e);
                        } else if (EspionageState.poisonWellCooldown[i] <= 0) {
                            game.combatManager.poisonWell(i, e);
                        }
                    }
                }
            }
        }

        if (Faction[i] === ctx.myFactionId && UnitType[i] === 147 && Combat.hp[i] > 0) {
            for (const e of snapshotActiveEntities()) {
                if (Faction[e] === targetFac && (Masks[e] & ComponentMask.Combat) !== 0 && Combat.hp[e] > 0) {
                    const ut = UnitType[e];
                    const dSq = (Transform.x[e] - Transform.x[i]) ** 2 + (Transform.y[e] - Transform.y[i]) ** 2;
                    if (dSq <= 85 * 85) {
                        const isDef = ut === 4 || ut === 11 || ut === 22 || ut === 23 || ut === 32 || ut === 45 || ut === 141;
                        if (isDef && EspionageState.satchelCooldown[i] <= 0) {
                            game.combatManager.plantSatchelCharge(i, e);
                        }
                        const isProd = ut === 7 || ut === 9 || ut === 29 || ut === 46 || ut === 68 || ut === 69 || ut === 70 || ut === 71 || ut === 72 || ut === 73 || ut === 74;
                        if (isProd && EspionageState.sabotageQueueCooldown[i] <= 0) {
                            game.combatManager.sabotageProductionQueue(i, e);
                        }
                    }
                    const isHero = ut === 15 || ut === 21 || ut === 28 || ut === 34 || ut === 36 || ut === 37 || ut === 40 || ut === 53 || ut === 54;
                    if (!isHero && ut !== 1 && Combat.maxHp[e] <= 700 && dSq <= 90 * 90 && EspionageState.briberyCooldown[i] <= 0 && ctx.getGold() >= 100) {
                        game.combatManager.bribeEnemyUnit(i, e);
                    }
                }
            }
        }
    }

    for (const satchel of ActiveSatchelCharges) {
        const bId = satchel.targetEntity;
        if (bId !== -1 && Faction[bId] === ctx.myFactionId && Combat.hp[bId] > 0) {
            let closestWorker = -1;
            let minDist = Infinity;
            for (const w of snapshotActiveEntities()) {
                if (Faction[w] === ctx.myFactionId && UnitType[w] === 1 && Combat.hp[w] > 0) {
                    const d = Math.hypot(Transform.x[w] - Transform.x[bId], Transform.y[w] - Transform.y[bId]);
                    if (d < minDist) {
                        minDist = d;
                        closestWorker = w;
                    }
                }
            }
            if (closestWorker !== -1) {
                const bx = Transform.x[bId];
                const by = Transform.y[bId];
                const angle = Math.atan2(by - Transform.y[closestWorker], bx - Transform.x[closestWorker]);
                Transform.x[closestWorker] += Math.cos(angle) * 55 * 0.05;
                Transform.y[closestWorker] += Math.sin(angle) * 55 * 0.05;
            }
        }
    }
}

function updateDiplomacyAndCityStateStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;

    if (ctx.aiState === 'Gathering' && ctx.getGold() >= 250 && simulationRandom() < 0.25) {
        for (const cs of CityStates) {
            if (cs.isRazed) continue;
            if (cs.aiInfluence < 70 || cs.playerInfluence >= cs.aiInfluence) {
                game.combatManager.sendCityStateGoldTribute(cs.id, ctx.myFactionId);
                break;
            }
        }
    }

    if (ctx.aiState === 'Attacking') {
        for (const cs of CityStates) {
            if (cs.isRazed) continue;
            if (cs.suzerain === ctx.myFactionId && cs.callToArmsCooldown <= 0) {
                game.combatManager.callCityStateToArms(cs.id, ctx.myFactionId);
                break;
            }
        }
    }

    if (!ctx.isPlayerSide && MajorDiplomacy.tributeDemanded === 0 && MajorDiplomacy.napTimer <= 0 && ctx.currentWave >= 2 && simulationRandom() < 0.05) {
        let myArmy = 0;
        let playerArmy = 0;
        for (const i of snapshotActiveEntities()) {
            if ((Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0 && UnitType[i] !== 1 && UnitType[i] !== 3 && UnitType[i] !== 14) {
                if (Faction[i] === ctx.myFactionId) myArmy++;
                else if (Faction[i] === targetFac) playerArmy++;
            }
        }

        if (myArmy >= playerArmy * 2 && myArmy >= 8) {
            MajorDiplomacy.tributeDemanded = 150;
            MajorDiplomacy.tributeDemandTimer = 30;
            game.renderManager.spawnDamageText(
                (-game.camera.x + window.innerWidth / 2) / game.camera.scale,
                (-game.camera.y + window.innerHeight / 2) / game.camera.scale - 80,
                '⚠️ ENEMY DEMANDS 150 GOLD TRIBUTE OR WAR!',
                false,
                0xef4444,
            );
            game.audio.playSpatial('alert', 0, 0, 0, 0);
        }
    }
}

function updateWorldBossRaidStrategy(ctx: AISpecializedStrategyContext): void {
    const { game } = ctx;
    const targetFac = ctx.enemyFactionId;

    let targetBoss = -1;
    let isCriticalBoss = false;

    for (const b of snapshotActiveEntities()) {
        if (WorldBossState.isWorldBoss[b] === 1 && Combat.hp[b] > 0) {
            if (Combat.hp[b] < Combat.maxHp[b] * 0.5) {
                const nearby = game.grid.query(Transform.x[b], Transform.y[b], 200);
                const playerFoes = nearby.some((u) => Faction[u] === targetFac && Combat.hp[u] > 0);
                if (playerFoes) {
                    targetBoss = b;
                    isCriticalBoss = true;
                    break;
                }
            }

            if (targetBoss === -1 && simulationRandom() < 0.2) {
                targetBoss = b;
            }
        }
    }

    if (targetBoss !== -1) {
        const combatTroops: number[] = [];
        for (const i of snapshotActiveEntities()) {
            if (Faction[i] === ctx.myFactionId && (Masks[i] & ComponentMask.Combat) !== 0 && Combat.hp[i] > 0 && UnitType[i] !== 1 && UnitType[i] !== 3 && UnitType[i] !== 14) {
                combatTroops.push(i);
            }
        }

        if (combatTroops.length >= 8 || (isCriticalBoss && combatTroops.length >= 5)) {
            const bx = Transform.x[targetBoss];
            const by = Transform.y[targetBoss];

            for (const u of combatTroops) {
                let inDanger = false;
                if (WorldBossState.telegraphTimer[targetBoss] > 0) {
                    const tx = WorldBossState.telegraphX[targetBoss];
                    const ty = WorldBossState.telegraphY[targetBoss];
                    const trad = WorldBossState.telegraphRadius[targetBoss];
                    const d = Math.hypot(Transform.x[u] - tx, Transform.y[u] - ty);
                    if (d <= trad) inDanger = true;
                }

                if (inDanger) {
                    const angle = Math.atan2(Transform.y[u] - WorldBossState.telegraphY[targetBoss], Transform.x[u] - WorldBossState.telegraphX[targetBoss]);
                    Transform.x[u] += Math.cos(angle) * 70 * 0.05;
                    Transform.y[u] += Math.sin(angle) * 70 * 0.05;
                } else {
                    const dToBoss = Math.hypot(Transform.x[u] - bx, Transform.y[u] - by);
                    if (dToBoss > 80) {
                        const angle = Math.atan2(by - Transform.y[u], bx - Transform.x[u]);
                        Transform.x[u] += Math.cos(angle) * 55 * 0.05;
                        Transform.y[u] += Math.sin(angle) * 55 * 0.05;
                    }
                }
            }
        }
    }
}
