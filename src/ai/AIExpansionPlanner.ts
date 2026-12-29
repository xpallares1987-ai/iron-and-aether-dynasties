import { simulationRandom } from '../core/DeterministicRandom';
import {
    Combat,
    ComponentMask,
    Faction,
    Masks,
    Squad,
    SquadTargetX,
    SquadTargetY,
    Transform,
    UnitStance,
    UnitType,
    snapshotActiveEntities,
} from '../ecs/Components';
import { GameConfig } from '../config/GameConfig';
import { isBuildingType, isTownHall } from '../ecs/structureTypes';
import { beginConstruction } from '../economy/Construction';
import { buildTimeSeconds } from '../economy/ConstructionRules';
import type { Game } from '../Game';
import { findSafeBuildSpot, type BuildSpotPoint } from './AIBuildPlacement';
import {
    computeCounterStructurePlan,
    type EnemyThreatProfile,
} from './AICounterPlanner';
import type { AIDifficultyLevel } from './AIDifficulty';
import type { AIPersonalityProfile } from './AIPersonality';

export function collectExistingStructurePositions(game: Game): BuildSpotPoint[] {
    const occupied: BuildSpotPoint[] = [];
    for (const i of snapshotActiveEntities()) {
        if ((Masks[i] & ComponentMask.Transform) !== 0 && isBuildingType(UnitType[i])) {
            occupied.push({ x: Transform.x[i], y: Transform.y[i] });
        }
    }
    const mm = game.mapManager;
    if (mm?.resourceNodes) {
        for (let r = 0; r < mm.resourceNodes.length; r++) {
            occupied.push(mm.resourceNodes[r]);
        }
    }
    return occupied;
}

export function findSafeAISpot(
    game: Game,
    originX: number,
    originY: number,
    minRadius: number,
    maxRadius: number,
    occupied: BuildSpotPoint[],
    options?: {
        minClearance?: number;
        preferDirection?: { dx: number; dy: number };
        isWall?: boolean;
    }
): BuildSpotPoint | null {
    const spot = findSafeBuildSpot({
        originX,
        originY,
        minRadius,
        maxRadius,
        cols: game.cols,
        rows: game.rows,
        tileGrid: game.mapManager?.grid,
        globalCostField: game.pathfindingManager?.globalCostField,
        existingStructures: occupied,
        minClearance: options?.minClearance ?? 70,
        preferDirection: options?.preferDirection,
        isWall: options?.isWall,
        rnd: simulationRandom,
    });
    if (spot) occupied.push(spot);
    return spot;
}

export function dispatchAIScout(params: {
    game: Game;
    myFactionId: number;
    theirBase: { x: number; y: number };
    scoutSquadId: number;
    scoutWaypointIndex: number;
}): number {
    const { game, myFactionId, theirBase, scoutSquadId, scoutWaypointIndex } = params;
    const mapW = game.cols * 20;
    const mapH = game.rows * 20;
    const waypoints: BuildSpotPoint[] = [
        { x: theirBase.x, y: theirBase.y },
        { x: mapW * 0.5, y: mapH * 0.5 },
        { x: mapW * 0.25, y: mapH * 0.5 },
        { x: mapW * 0.75, y: mapH * 0.5 },
    ];
    const nodes = game.mapManager?.resourceNodes;
    if (nodes && nodes.length > 0) {
        const node = nodes[scoutWaypointIndex % nodes.length];
        waypoints.push({ x: node.x, y: node.y });
    }
    const target = waypoints[scoutWaypointIndex % waypoints.length];

    let scoutId = -1;
    for (const u of snapshotActiveEntities()) {
        if ((Masks[u] & ComponentMask.Combat) === 0 || Faction[u] !== myFactionId || Combat.hp[u] <= 0) continue;
        const ut = UnitType[u];
        if (ut === 8) {
            scoutId = u;
            break;
        }
        if (scoutId === -1 && (ut === 2 || ut === 0)) {
            scoutId = u;
        }
    }
    if (scoutId !== -1) {
        Squad[scoutId] = scoutSquadId;
        SquadTargetX[scoutSquadId] = target.x;
        SquadTargetY[scoutSquadId] = target.y;
    }
    return scoutWaypointIndex + 1;
}

export interface AIExpansionContext {
    game: Game;
    myFactionId: number;
    theirBase: { x: number; y: number };
    currentWave: number;
    difficulty: AIDifficultyLevel;
    personality: AIPersonalityProfile;
    threat: EnemyThreatProfile;
    getGold: () => number;
    setGold: (v: number) => void;
    getWood: () => number;
    setWood: (v: number) => void;
    getStone: () => number;
    setStone: (v: number) => void;
}

/**
 * Handles AI base expansion, Town Hall tier upgrades, tower upgrades, walls/gates,
 * and reactive counter-building (early Siege Workshop vs fortifications, early Air
 * Building vs flyers, extra Guard Towers vs rushes).
 */
export function runAIExpansionPlanner(ctx: AIExpansionContext): void {
    const { game, myFactionId, theirBase, currentWave, difficulty, personality, threat } = ctx;
    let myBarracksCount = 0;
    let myTowerCount = 0;
    let mySiegeWorkshopCount = 0;
    let myBlacksmithCount = 0;
    let myAltarCount = 0;
    let myDockCount = 0;
    let myAirBuildingCount = 0;
    let hasVault = false;
    const myBases: { x: number; y: number; id: number; type: number }[] = [];
    const occupied = collectExistingStructurePositions(game);

    const active = snapshotActiveEntities();
    for (let idx = 0; idx < active.length; idx++) {
        const i = active[idx];
        if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === myFactionId) {
            const ut = UnitType[i];
            if (ut === 7) myBarracksCount++;
            if (ut === 4 || ut === 45) myTowerCount++;
            if (ut === 29) mySiegeWorkshopCount++;
            if (ut === 9) myBlacksmithCount++;
            if (ut === 51 || ut === 52) myAltarCount++;
            if (ut === 46 || ut === 72 || ut === 73 || ut === 74) myDockCount++;
            if (ut === 68 || ut === 69 || ut === 70 || ut === 71) myAirBuildingCount++;
            if (ut === 117 && Combat.hp[i] > 0) hasVault = true;
            if (isTownHall(ut)) {
                myBases.push({ x: Transform.x[i], y: Transform.y[i], id: i, type: ut });
            }
        }
    }

    const structurePlan = computeCounterStructurePlan(threat, difficulty, personality.id, currentWave);
    const targetBarracks = Math.floor(currentWave / 2) + 1 + structurePlan.extraBarracks;
    const targetTowers = Math.max(0, currentWave + 1 + personality.towerTargetBonus + structurePlan.extraTowers);

    const towerCostWood = 50;
    const towerCostStone = 50;
    const barracksCostWood = 100;
    const barracksCostStone = 50;
    const baseCostWood = 300;
    const baseCostStone = 300;

    // Upgrade AI Town Hall to Tier 2 / Tier 3
    const currentTier = game.getTownHallTier(myFactionId);
    if (currentTier === 1 && currentWave >= 2 && ctx.getGold() >= 220 && ctx.getWood() >= 160 && myBases.length > 0) {
        const baseToUpgrade = myBases.find(b => b.type === 5);
        if (baseToUpgrade) {
            ctx.setGold(ctx.getGold() - 220);
            ctx.setWood(ctx.getWood() - 160);
            game.combatManager.upgradeTownHall(baseToUpgrade.id);
        }
    } else if (currentTier === 2 && currentWave >= 4 && ctx.getGold() >= 350 && ctx.getWood() >= 250 && ctx.getStone() >= 100 && myBases.length > 0) {
        const baseToUpgrade = myBases.find(b => [75, 76, 78, 80].includes(b.type));
        if (baseToUpgrade) {
            ctx.setGold(ctx.getGold() - 350);
            ctx.setWood(ctx.getWood() - 250);
            ctx.setStone(ctx.getStone() - 100);
            game.combatManager.upgradeTownHall(baseToUpgrade.id);
        }
    }

    // Build Secondary Bases if rich (max 3 bases)
    if (myBases.length < 3 && ctx.getWood() >= baseCostWood && ctx.getStone() >= baseCostStone) {
        const nodes = game.mapManager.resourceNodes;
        if (nodes.length > 0) {
            const targetNode = nodes[Math.floor(simulationRandom() * nodes.length)];
            let hasBaseNear = false;
            for (let idx = 0; idx < active.length; idx++) {
                const i = active[idx];
                if ((Masks[i] & ComponentMask.Faction) !== 0 && isTownHall(UnitType[i])) {
                    const dx = Transform.x[i] - targetNode.x;
                    const dy = Transform.y[i] - targetNode.y;
                    if (dx * dx + dy * dy < 1000 * 1000) {
                        hasBaseNear = true;
                        break;
                    }
                }
            }
            if (!hasBaseNear) {
                const spot = findSafeAISpot(game, targetNode.x, targetNode.y, 90, 200, occupied, { minClearance: 90 });
                if (spot) {
                    ctx.setWood(ctx.getWood() - baseCostWood);
                    ctx.setStone(ctx.getStone() - baseCostStone);
                    beginConstruction(game.combatManager.spawnBase(myFactionId, spot.x, spot.y), buildTimeSeconds('Castle'), true);
                    for (let p = 0; p < 20; p++) {
                        game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
                    }
                }
            }
        }
    }

    // Build Barracks
    if (myBases.length > 0 && myBarracksCount < targetBarracks && ctx.getWood() >= barracksCostWood && ctx.getStone() >= barracksCostStone) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const dir = { dx: theirBase.x - base.x, dy: theirBase.y - base.y };
        const spot = findSafeAISpot(game, base.x, base.y, 130, 340, occupied, { minClearance: 76, preferDirection: dir });
        if (spot) {
            ctx.setWood(ctx.getWood() - barracksCostWood);
            ctx.setStone(ctx.getStone() - barracksCostStone);
            beginConstruction(game.combatManager.spawnBarracks(myFactionId, spot.x, spot.y), buildTimeSeconds('Barracks'), true);
            for (let p = 0; p < 20; p++) {
                game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
            }
        }
    }

    // Build Blacksmith
    const bsCost = GameConfig.costs.buildings.blacksmith;
    if (myBases.length > 0 && myBlacksmithCount < 1 && currentWave >= 1 && ctx.getGold() >= bsCost.gold && ctx.getWood() >= bsCost.wood) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const spot = findSafeAISpot(game, base.x, base.y, 110, 260, occupied, { minClearance: 72 });
        if (spot) {
            ctx.setGold(ctx.getGold() - bsCost.gold);
            ctx.setWood(ctx.getWood() - bsCost.wood);
            beginConstruction(game.combatManager.spawnBlacksmith(myFactionId, spot.x, spot.y), buildTimeSeconds('Blacksmith'), true);
            for (let p = 0; p < 20; p++) game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
        }
    }

    // Build Altar if missing
    if (myBases.length > 0 && myAltarCount === 0 && ctx.getGold() >= 180 && ctx.getWood() >= 50) {
        const base = myBases[0];
        const spot = findSafeAISpot(game, base.x, base.y, 90, 220, occupied, { minClearance: 72 });
        if (spot) {
            ctx.setGold(ctx.getGold() - 180);
            ctx.setWood(ctx.getWood() - 50);
            beginConstruction(game.combatManager.spawnAltar(myFactionId, spot.x, spot.y), buildTimeSeconds('Altar'), true);
            for (let p = 0; p < 20; p++) game.combatManager.spawnParticle(spot.x, spot.y, 0xfbbf24, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
        }
    }

    // Build Siege Workshop (reactively accelerated to Wave 1+ when opponent builds towers/walls)
    const swCost = GameConfig.costs.buildings.siege_workshop;
    const wantsSiegeWorkshop = currentWave >= 2 || structurePlan.earlySiegeWorkshop;
    if (myBases.length > 0 && mySiegeWorkshopCount < 1 && wantsSiegeWorkshop && ctx.getGold() >= swCost.gold && ctx.getWood() >= swCost.wood && ctx.getStone() >= swCost.stone) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const spot = findSafeAISpot(game, base.x, base.y, 140, 320, occupied, { minClearance: 78 });
        if (spot) {
            ctx.setGold(ctx.getGold() - swCost.gold);
            ctx.setWood(ctx.getWood() - swCost.wood);
            ctx.setStone(ctx.getStone() - swCost.stone);
            beginConstruction(game.combatManager.spawnSiegeWorkshop(myFactionId, spot.x, spot.y), buildTimeSeconds('SiegeWorkshop'), true);
            for (let p = 0; p < 20; p++) game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
        }
    }

    // Build Faction Dock (on naval maps)
    let isNavalMap = (game.currentScenario?.id?.startsWith('highseas') ?? false) || (game.currentScenario?.id?.includes('archipelago') ?? false);
    let dockX = -1;
    let dockY = -1;
    if (myBases.length > 0 && game.mapManager.grid.length > 0) {
        const base = myBases[0];
        let closestDist = Infinity;
        for (let c = 0; c < game.cols; c += 2) {
            for (let r = 0; r < game.rows; r += 2) {
                if (game.mapManager.grid[c] && game.mapManager.grid[c][r] === 1) {
                    isNavalMap = true;
                    const wx = c * 20 + 10;
                    const wy = r * 20 + 10;
                    const d = (wx - base.x) ** 2 + (wy - base.y) ** 2;
                    if (d < closestDist) {
                        closestDist = d;
                        dockX = wx;
                        dockY = wy;
                    }
                }
            }
        }
    }
    if (myBases.length > 0 && isNavalMap && myDockCount === 0 && ctx.getGold() >= 160 && ctx.getWood() >= 200) {
        const base = myBases[0];
        if (dockX === -1) {
            dockX = base.x - 120;
            dockY = base.y;
        }
        ctx.setGold(ctx.getGold() - 160);
        ctx.setWood(ctx.getWood() - 200);
        beginConstruction(game.combatManager.spawnFactionDock(myFactionId, dockX, dockY), buildTimeSeconds('Shipyard'), true);
        for (let p = 0; p < 20; p++) game.combatManager.spawnParticle(dockX, dockY, 0x0284c7, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
    }

    // Build Faction Air Building (reactively accelerated when opponent fields flyers or heavy fortifications)
    const wantsAirBuilding = currentWave >= 2 || structurePlan.earlyAirBuilding;
    if (myBases.length > 0 && myAirBuildingCount === 0 && wantsAirBuilding && ctx.getGold() >= 180 && ctx.getWood() >= 200) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const spot = findSafeAISpot(game, base.x, base.y, 130, 320, occupied, { minClearance: 76 });
        if (spot) {
            ctx.setGold(ctx.getGold() - 180);
            ctx.setWood(ctx.getWood() - 200);
            beginConstruction(game.combatManager.spawnAirBuilding(myFactionId, spot.x, spot.y), buildTimeSeconds('AirBuilding'), true);
            for (let p = 0; p < 20; p++) game.combatManager.spawnParticle(spot.x, spot.y, 0x38bdf8, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
        }
    }

    // Build Towers (forward expansion OR defensive clustering around base)
    if (myBases.length > 0 && myTowerCount < targetTowers && ctx.getWood() >= towerCostWood && ctx.getStone() >= towerCostStone) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const dir = { dx: theirBase.x - base.x, dy: theirBase.y - base.y };
        const minR = threat.enemyNearBase ? 90 : 180;
        const maxR = threat.enemyNearBase ? 280 : Math.min(1400, 320 + myTowerCount * 160);
        const spot = findSafeAISpot(game, base.x, base.y, minR, maxR, occupied, {
            minClearance: 60,
            preferDirection: threat.enemyNearBase ? undefined : dir,
        });
        if (spot) {
            ctx.setWood(ctx.getWood() - towerCostWood);
            ctx.setStone(ctx.getStone() - towerCostStone);
            beginConstruction(game.combatManager.spawnTower(myFactionId, spot.x, spot.y), buildTimeSeconds('Tower'), true);
            for (let p = 0; p < 20; p++) {
                game.combatManager.spawnParticle(spot.x, spot.y, 0x555555, 4, 1.0, (simulationRandom() - 0.5) * 100, -simulationRandom() * 150);
            }
        }
    }

    // Upgrade Towers to Cannon/Magic
    if (myBases.length > 0 && ctx.getWood() > 150 && ctx.getStone() > 150 && simulationRandom() < 0.1) {
        for (let idx = 0; idx < active.length; idx++) {
            const i = active[idx];
            if ((Masks[i] & ComponentMask.Faction) !== 0 && Faction[i] === myFactionId && UnitType[i] === 4) {
                const toType = simulationRandom() > 0.5 ? 'CannonTower' : 'MagicTower';
                const cost = toType === 'CannonTower' ? GameConfig.costs.upgrades.cannonTower : GameConfig.costs.upgrades.magicTower;
                if (ctx.getWood() >= cost.wood && ctx.getStone() >= cost.stone) {
                    ctx.setWood(ctx.getWood() - cost.wood);
                    ctx.setStone(ctx.getStone() - cost.stone);
                    UnitType[i] = toType === 'CannonTower' ? 22 : 23;
                    game.combatManager.initCombatTypes(i, UnitType[i]);
                    Combat.maxHp[i] += 500;
                    Combat.hp[i] += 500;
                    Combat.damage[i] = toType === 'CannonTower' ? 40 : 15;
                    Combat.attackRange[i] = toType === 'CannonTower' ? 120 : 150;
                    game.combatManager.spawnParticle(Transform.x[i], Transform.y[i], 0xffff00, 4, 1.0, 0, -50);
                    break;
                }
            }
        }
    }

    // Build Relic Vault (UnitType 117)
    if (myBases.length > 0 && !hasVault && ctx.getGold() >= 175 && ctx.getWood() >= 100 && ctx.getStone() >= 50) {
        const base = myBases[0];
        const spot = findSafeAISpot(game, base.x, base.y, 120, 240, occupied, { minClearance: 72 });
        if (spot) {
            ctx.setGold(ctx.getGold() - 175);
            ctx.setWood(ctx.getWood() - 100);
            ctx.setStone(ctx.getStone() - 50);
            beginConstruction(game.combatManager.spawnRelicVault(myFactionId, spot.x, spot.y), buildTimeSeconds('RelicVault'), true);
        }
    }

    // Build Walls/Gates around bases safely (never blocking chokepoints)
    if (myBases.length > 0 && ctx.getWood() > 100 && ctx.getStone() > 50 && simulationRandom() < 0.1) {
        const base = myBases[Math.floor(simulationRandom() * myBases.length)];
        const dir = { dx: theirBase.x - base.x, dy: theirBase.y - base.y };
        const spot = findSafeAISpot(game, base.x, base.y, 240, 440, occupied, {
            minClearance: 48,
            preferDirection: dir,
            isWall: true,
        });
        if (spot) {
            if (simulationRandom() < 0.25) {
                ctx.setWood(ctx.getWood() - GameConfig.costs.buildings.gate.wood);
                ctx.setStone(ctx.getStone() - GameConfig.costs.buildings.gate.stone);
                const id = game.combatManager.spawnGate(myFactionId, spot.x, spot.y);
                beginConstruction(id, buildTimeSeconds('Gate'), true);
                UnitStance[id] = 1;
                const col = Math.floor(spot.x / 20);
                const row = Math.floor(spot.y / 20);
                game.pathfindingManager.toggleObstacle(col, row, false);
            } else {
                ctx.setWood(ctx.getWood() - GameConfig.costs.buildings.wall.wood);
                ctx.setStone(ctx.getStone() - GameConfig.costs.buildings.wall.stone);
                beginConstruction(game.combatManager.spawnWall(myFactionId, spot.x, spot.y), buildTimeSeconds('Wall'), true);
                const col = Math.floor(spot.x / 20);
                const row = Math.floor(spot.y / 20);
                game.pathfindingManager.toggleObstacle(col, row, true);
            }
        }
    }
}
