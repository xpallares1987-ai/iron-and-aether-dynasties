import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import { ComponentMask, Faction, Masks, Transform } from '../../ecs/Components';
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
        combatManager: { spawnPlacedEntity: vi.fn(), castHeroAbility: vi.fn() },
        heroManager: { useItem: vi.fn() },
        inputManager: { orderCommandHandler: { executeMoveOrder: vi.fn() } },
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

    it('remote CAST_SPELL cannot trigger the local hero in multiplayer', () => {
        const { game, controller } = makeController(0);
        controller.isMultiplayerActive = true;
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 1, spellName: 'BattleCry' }));
        expect(game.combatManager.castHeroAbility).not.toHaveBeenCalled();
        controller.executeCommand(cmd({ type: 'CAST_SPELL', playerIndex: 0, spellName: 'BattleCry' }));
        expect(game.combatManager.castHeroAbility).toHaveBeenCalledWith('BattleCry');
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

    it('BUY_HERO validates and deducts the hero cost', () => {
        const { game, controller } = makeController(0);
        game.aiFood = 0;
        controller.executeCommand(cmd({ type: 'BUY_HERO', playerIndex: 1, unitType: 21, targetX: 0, targetY: 0 }));
        expect(game.combatManager.spawnPlacedEntity).not.toHaveBeenCalled();

        game.aiFood = 1000;
        controller.executeCommand(cmd({ type: 'BUY_HERO', playerIndex: 1, unitType: 21, targetX: 5, targetY: 6 }));
        expect(game.combatManager.spawnPlacedEntity).toHaveBeenCalledWith({
            type: 'Hero', unitTypeNumber: 21, faction: 1, x: 5, y: 6,
        });
        expect(game.aiResources).toBe(1000 - 200); // hero-tier gold cost
        expect(game.aiFood).toBe(1000 - 50);
    });
});
