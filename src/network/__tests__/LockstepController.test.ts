import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import { Combat, ComponentMask, ConstructionProgress, Faction, Masks, Transform, UnitType } from '../../ecs/Components';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { NetworkCommand } from '../NetworkTypes';

const HOST_ENTITY = 10;
const GUEST_ENTITY = 11;

function makeController(localPlayerIndex = 0) {
    const game = {
        resources: 1000, wood: 1000, stone: 1000, food: 1000,
        aiResources: 1000, aiWood: 1000, aiStone: 1000, aiFood: 1000,
        gameTime: 0,
        combatManager: {
            spawnPlacedEntity: vi.fn(), castHeroAbility: vi.fn(), castHeroAbilityForEntity: vi.fn(),
            ungarrisonAll: vi.fn(), applyTowerUpgrade: vi.fn(), applyFlakUpgrade: vi.fn(), researchUpgrade: vi.fn(),
        },
        heroManager: { useItem: vi.fn() },
        moraleManager: { triggerRallyHorn: vi.fn(), triggerFearRoar: vi.fn(), triggerHoldLine: vi.fn(), setSquadFormation: vi.fn() },
        commanderManager: { executePower: vi.fn(), setArchetype: vi.fn(), setMastery: vi.fn() },
        inputManager: { orderCommandHandler: { executeMoveOrder: vi.fn(), executePatrolOrder: vi.fn(), executePossessOrder: vi.fn() } },
        hasBuilding: vi.fn(() => true),
        getTownHallTier: vi.fn(() => 3),
        applyStance: vi.fn(),
        queueUnit: vi.fn(),
        cancelQueueItem: vi.fn(),
    };
    const replay = { isRecording: false, recordTurn: vi.fn() };
    const controller = new LockstepController(
        game as unknown as Game,
        replay as unknown as ReplayManager,
    );
    controller.localPlayerIndex = localPlayerIndex;
    return { game, replay, controller };
}

function cmd(partial: Partial<NetworkCommand>): NetworkCommand {
    return { type: 'MOVE', playerIndex: 1, timestamp: 1, ...partial };
}

function placeEntity(id: number, faction: number, x: number, y: number) {
    Masks[id] = ComponentMask.Transform | ComponentMask.Faction;
    Faction[id] = faction;
    Transform.x[id] = x;
    Transform.y[id] = y;
}

afterEach(() => {
    for (const id of [HOST_ENTITY, GUEST_ENTITY]) {
        Masks[id] = 0;
        Faction[id] = 0;
        Transform.x[id] = 0;
        Transform.y[id] = 0;
        Combat.hp[id] = 0;
        UnitType[id] = 0;
        ConstructionProgress[id] = 0;
    }
    vi.restoreAllMocks();
});

describe('handleRemoteTurnPacket', () => {
    it('drops commands claiming the local player index', () => {
        const { controller } = makeController(0);
        controller.handleRemoteTurnPacket({
            turn: 2,
            commands: [
                cmd({ playerIndex: 1, entityIds: [GUEST_ENTITY] }),
                cmd({ playerIndex: 0, entityIds: [HOST_ENTITY] }),
                cmd({ playerIndex: 7, entityIds: [HOST_ENTITY] }),
            ],
        });
        const queued = (controller as any).remoteCommandQueue.get(2) as NetworkCommand[];
        expect(queued).toHaveLength(1);
        expect(queued[0].playerIndex).toBe(1);
    });

    it('derives the expected remote index from the guest role too', () => {
        const { controller } = makeController(1);
        controller.handleRemoteTurnPacket({
            turn: 2,
            commands: [cmd({ playerIndex: 0 }), cmd({ playerIndex: 1 })],
        });
        const queued = (controller as any).remoteCommandQueue.get(2) as NetworkCommand[];
        expect(queued).toHaveLength(1);
        expect(queued[0].playerIndex).toBe(0);
    });

    it('ignores turns that were already executed', () => {
        const { controller } = makeController(0);
        controller.currentTurn = 5;
        controller.handleRemoteTurnPacket({ turn: 3, commands: [cmd({})] });
        expect((controller as any).remoteCommandQueue.has(3)).toBe(false);
    });

    it('drops turns below turnDelay, far-future turns and duplicates', () => {
        const { controller } = makeController(0);
        const queue = (controller as any).remoteCommandQueue as Map<number, NetworkCommand[]>;
        controller.handleRemoteTurnPacket({ turn: 1, commands: [] });
        expect(queue.has(1)).toBe(false);
        // currentTurn 0, turnDelay 2: the furthest an honest peer sends is 5.
        controller.handleRemoteTurnPacket({ turn: 6, commands: [] });
        expect(queue.has(6)).toBe(false);
        controller.handleRemoteTurnPacket({ turn: 5, commands: [] });
        expect(queue.has(5)).toBe(true);
        controller.handleRemoteTurnPacket({ turn: 2, commands: [cmd({ playerIndex: 1 })] });
        controller.handleRemoteTurnPacket({ turn: 2, commands: [cmd({ playerIndex: 1 }), cmd({ playerIndex: 1 })] });
        expect(queue.get(2)).toHaveLength(1);
    });
});

describe('executeCommand ownership', () => {
    it('MOVE issues a real move order for the issuer\'s own entities only (no teleport)', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 1, 1);
        placeEntity(GUEST_ENTITY, 1, 2, 2);
        controller.executeCommand(cmd({
            type: 'MOVE', playerIndex: 1,
            entityIds: [GUEST_ENTITY, HOST_ENTITY, GUEST_ENTITY], targetX: 50, targetY: 60,
        }));
        expect(game.inputManager.orderCommandHandler.executeMoveOrder)
            .toHaveBeenCalledWith([GUEST_ENTITY], 50, 60, 1);
        expect(Transform.x[GUEST_ENTITY]).toBe(2);
        expect(Transform.x[HOST_ENTITY]).toBe(1);
    });

    it('SET_STANCE applies only to own entities and valid stances', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        controller.executeCommand(cmd({ type: 'SET_STANCE', playerIndex: 1, entityIds: [HOST_ENTITY, GUEST_ENTITY], stance: 9 }));
        expect(game.applyStance).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'SET_STANCE', playerIndex: 1, entityIds: [HOST_ENTITY, GUEST_ENTITY], stance: 1 }));
        expect(game.applyStance).toHaveBeenCalledWith([GUEST_ENTITY], 1);
    });

    it('USE_ITEM only applies to own entities', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        controller.executeCommand(cmd({ type: 'USE_ITEM', playerIndex: 1, entityIds: [HOST_ENTITY], slotIndex: 0 }));
        expect(game.heroManager.useItem).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'USE_ITEM', playerIndex: 1, entityIds: [GUEST_ENTITY], slotIndex: 2 }));
        expect(game.heroManager.useItem).toHaveBeenCalledWith(GUEST_ENTITY, 2);
    });

    it('ignores commands from non-player indices', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 1, 1);
        controller.executeCommand(cmd({ type: 'MOVE', playerIndex: 5, entityIds: [HOST_ENTITY], targetX: 9, targetY: 9 }));
        controller.executeCommand(cmd({ type: 'BUILD_STRUCTURE', playerIndex: 5, buildingType: 'bld_barracks', targetX: 0, targetY: 0 }));
        expect(game.inputManager.orderCommandHandler.executeMoveOrder).not.toHaveBeenCalled();
        expect(game.combatManager.spawnPlacedEntity).not.toHaveBeenCalled();
    });

    it('CAST_SPELL casts with the issuer\'s own hero and allowlisted spells only', () => {
        const { game, controller } = makeController(0);
        controller.isMultiplayerActive = true;
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 1, entityIds: [HOST_ENTITY], spellName: 'BattleCry' }));
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 1, entityIds: [GUEST_ENTITY], spellName: 'NotASpell' }));
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 1, spellName: 'BattleCry' }));
        expect(game.combatManager.castHeroAbilityForEntity).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 1, entityIds: [GUEST_ENTITY], spellName: 'BattleCry' }));
        expect(game.combatManager.castHeroAbilityForEntity).toHaveBeenCalledWith(GUEST_ENTITY, 'BattleCry');
        expect(game.combatManager.castHeroAbility).not.toHaveBeenCalled();
    });

    it('PATROL and POSSESS act only on the issuer\'s entities', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        const handler = game.inputManager.orderCommandHandler;
        controller.executeCommand(cmd({ type: 'PATROL', playerIndex: 1, entityIds: [HOST_ENTITY, GUEST_ENTITY], targetX: 7, targetY: 8 }));
        expect(handler.executePatrolOrder).toHaveBeenCalledWith([GUEST_ENTITY], 7, 8);
        controller.executeCommand(cmd({ type: 'POSSESS', playerIndex: 0, entityIds: [HOST_ENTITY, GUEST_ENTITY], targetX: 3, targetY: 4 }));
        expect(handler.executePossessOrder).toHaveBeenCalledWith([HOST_ENTITY], 3, 4);
        controller.executeCommand(cmd({ type: 'PATROL', playerIndex: 1, entityIds: [GUEST_ENTITY] }));
        expect(handler.executePatrolOrder).toHaveBeenCalledTimes(1);
    });

    it('UNGARRISON only empties the issuer\'s own host', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        controller.executeCommand(cmd({ type: 'UNGARRISON', playerIndex: 1, targetEntityId: HOST_ENTITY }));
        expect(game.combatManager.ungarrisonAll).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'UNGARRISON', playerIndex: 1, targetEntityId: GUEST_ENTITY }));
        expect(game.combatManager.ungarrisonAll).toHaveBeenCalledWith(GUEST_ENTITY);
    });
});

describe('executeCommand creation costs', () => {
    it('BUILD_STRUCTURE rejects non-structure types (no free spawns)', () => {
        const { game, controller } = makeController(0);
        for (const buildingType of ['unit_footman', 'hero_paladin', 'creep_gnoll', 'xxtowerxx', 'bld_unknown']) {
            controller.executeCommand(cmd({ type: 'BUILD_STRUCTURE', playerIndex: 1, buildingType, targetX: 0, targetY: 0 }));
        }
        expect(game.combatManager.spawnPlacedEntity).not.toHaveBeenCalled();
        expect(game.aiResources).toBe(1000);
    });

    it('BUILD_STRUCTURE deducts the config cost from the issuer pool', () => {
        const { game, controller } = makeController(0);
        controller.executeCommand(cmd({ type: 'BUILD_STRUCTURE', playerIndex: 1, buildingType: 'bld_barracks', targetX: 10, targetY: 20 }));
        expect(game.combatManager.spawnPlacedEntity).toHaveBeenCalledWith({
            type: 'bld_barracks', faction: 1, x: 10, y: 20,
        });
        expect(game.aiResources).toBe(1000 - 150); // barracks gold cost
        expect(game.resources).toBe(1000); // host pool untouched
    });

    it('BUILD_STRUCTURE is rejected when unaffordable, without deducting', () => {
        const { game, controller } = makeController(0);
        game.aiResources = 10;
        controller.executeCommand(cmd({ type: 'BUILD_STRUCTURE', playerIndex: 1, buildingType: 'bld_barracks', targetX: 0, targetY: 0 }));
        expect(game.combatManager.spawnPlacedEntity).not.toHaveBeenCalled();
        expect(game.aiResources).toBe(10);
    });

    it('UPGRADE_BUILDING upgrades the issuer\'s finished base tower and charges its pool', () => {
        const { game, controller } = makeController(0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        Combat.hp[GUEST_ENTITY] = 500;
        UnitType[GUEST_ENTITY] = 4;
        controller.executeCommand(cmd({ type: 'UPGRADE_BUILDING', playerIndex: 1, targetEntityId: GUEST_ENTITY, buildingType: 'CannonTower' }));
        expect(game.combatManager.applyTowerUpgrade).toHaveBeenCalledWith(GUEST_ENTITY, 'CannonTower');
        expect(game.aiResources).toBe(1000 - 100);
        expect(game.aiStone).toBe(1000 - 50);
        expect(game.resources).toBe(1000);
    });

    it('UPGRADE_BUILDING rejects foreign, unfinished, wrong-type and unknown upgrades', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        Combat.hp[HOST_ENTITY] = 500;
        UnitType[HOST_ENTITY] = 4;
        Combat.hp[GUEST_ENTITY] = 500;
        UnitType[GUEST_ENTITY] = 4;
        const up = (target: number, buildingType: string) =>
            controller.executeCommand(cmd({ type: 'UPGRADE_BUILDING', playerIndex: 1, targetEntityId: target, buildingType }));
        up(HOST_ENTITY, 'GuardTower');
        up(GUEST_ENTITY, 'GoldenTower');
        ConstructionProgress[GUEST_ENTITY] = 0.5;
        up(GUEST_ENTITY, 'GuardTower');
        ConstructionProgress[GUEST_ENTITY] = 0;
        UnitType[GUEST_ENTITY] = 22;
        up(GUEST_ENTITY, 'GuardTower');
        UnitType[GUEST_ENTITY] = 4;
        game.getTownHallTier.mockReturnValue(2);
        up(GUEST_ENTITY, 'MagicTower');
        game.hasBuilding.mockReturnValue(false);
        up(GUEST_ENTITY, 'CannonTower');
        game.aiResources = 10;
        up(GUEST_ENTITY, 'GuardTower');
        expect(game.combatManager.applyTowerUpgrade).not.toHaveBeenCalled();
        expect(game.aiResources).toBe(10);
    });

    it('UPGRADE_BUILDING to Flak accepts guard towers and charges 120g/80w/40s', () => {
        const { game, controller } = makeController(0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        Combat.hp[GUEST_ENTITY] = 500;
        UnitType[GUEST_ENTITY] = 45;
        controller.executeCommand(cmd({ type: 'UPGRADE_BUILDING', playerIndex: 1, targetEntityId: GUEST_ENTITY, buildingType: 'Flak' }));
        expect(game.combatManager.applyFlakUpgrade).toHaveBeenCalledWith(GUEST_ENTITY);
        expect(game.aiResources).toBe(1000 - 120);
        expect(game.aiWood).toBe(1000 - 80);
        expect(game.aiStone).toBe(1000 - 40);
    });
});

describe('executeCommand research, morale and commander', () => {
    it('RESEARCH is allowlisted, needs an owned source and is charged to the issuer', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        controller.executeCommand(cmd({ type: 'RESEARCH', playerIndex: 0, techName: 'NotATech' }));
        controller.executeCommand(cmd({ type: 'RESEARCH', playerIndex: 0, techName: 'Melee', targetEntityId: GUEST_ENTITY }));
        controller.executeCommand(cmd({ type: 'RESEARCH', playerIndex: 1, techName: 'Melee', targetEntityId: HOST_ENTITY }));
        expect(game.combatManager.researchUpgrade).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'RESEARCH', playerIndex: 0, techName: 'Melee', targetEntityId: HOST_ENTITY }));
        expect(game.combatManager.researchUpgrade).toHaveBeenCalledWith('Melee', HOST_ENTITY, 0);
        controller.executeCommand(cmd({ type: 'RESEARCH', playerIndex: 1, techName: 'Gunpowder', targetEntityId: GUEST_ENTITY }));
        expect(game.combatManager.researchUpgrade).toHaveBeenCalledWith('Gunpowder', GUEST_ENTITY, 1);
    });

    it('MORALE_ABILITY triggers the issuer\'s officer shouts and own-squad formations', () => {
        const { game, controller } = makeController(0);
        placeEntity(HOST_ENTITY, 0, 0, 0);
        placeEntity(GUEST_ENTITY, 1, 0, 0);
        const morale = game.moraleManager;
        controller.executeCommand(cmd({ type: 'MORALE_ABILITY', playerIndex: 1, abilityName: 'fearRoar' }));
        expect(morale.triggerFearRoar).toHaveBeenCalledWith(1);
        controller.executeCommand(cmd({ type: 'MORALE_ABILITY', playerIndex: 1, abilityName: 'selfDestruct' }));
        controller.executeCommand(cmd({ type: 'MORALE_ABILITY', playerIndex: 1, abilityName: 'formation', value: 9, entityIds: [GUEST_ENTITY] }));
        expect(morale.setSquadFormation).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'MORALE_ABILITY', playerIndex: 1, abilityName: 'formation', value: 2, entityIds: [HOST_ENTITY, GUEST_ENTITY] }));
        expect(morale.setSquadFormation).toHaveBeenCalledWith([GUEST_ENTITY], 2);
    });

    it('COMMANDER_ABILITY validates slots, archetypes and masteries for the issuer', () => {
        const { game, controller } = makeController(0);
        const cm = game.commanderManager;
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'power', slotIndex: 5, targetX: 1, targetY: 1 }));
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'power', slotIndex: 2 }));
        expect(cm.executePower).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'power', slotIndex: 2, targetX: 4, targetY: 5 }));
        expect(cm.executePower).toHaveBeenCalledWith(1, 2, 4, 5);
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'archetype', value: 7 }));
        expect(cm.setArchetype).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'archetype', value: 3 }));
        expect(cm.setArchetype).toHaveBeenCalledWith(1, 3);
        controller.executeCommand(cmd({ type: 'COMMANDER_ABILITY', playerIndex: 1, abilityName: 'mastery2', value: 25 }));
        expect(cm.setMastery).toHaveBeenCalledWith(1, 2, 25);
    });
});
