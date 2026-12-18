import { afterEach, describe, expect, it, vi } from 'vitest';
import { LockstepController } from '../LockstepController';
import { routeGamePacket, type GameNetTargets } from '../GameNetRouter';
import { Combat, ComponentMask, ConstructionProgress, Faction, Masks, Transform, UnitType } from '../../ecs/Components';
import { seedSimulationRandom } from '../../core/DeterministicRandom';
import type { Game } from '../../Game';
import type { ReplayManager } from '../../replay/ReplayManager';
import type { PeerConnection } from '../PeerConnection';
import type { NetworkPacket } from '../NetworkTypes';

const BARRACKS = 20;
const ENEMY_BARRACKS = 21;

function makeGame() {
    return {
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
}

function makeController(opts: { onDesync?: () => void; recording?: boolean } = {}) {
    const game = makeGame();
    const replay = { isRecording: opts.recording ?? false, recordTurn: vi.fn() };
    const controller = new LockstepController(
        game as unknown as Game,
        replay as unknown as ReplayManager,
        { onDesync: opts.onDesync },
    );
    return { game, replay, controller };
}

/** A peer connection whose sent packets are kept for inspection. */
function fakePeer() {
    const sent: NetworkPacket[] = [];
    const peer = { sendPacket: vi.fn((p: NetworkPacket) => { sent.push(p); }), disconnect: vi.fn() };
    return { peer: peer as unknown as PeerConnection, sent, raw: peer };
}

function sentTurns(sent: NetworkPacket[]): number[] {
    return sent.flatMap(p => (p.type === 'LOCKSTEP_TURN' ? [p.payload.turn] : []));
}

function placeBuilding(id: number, faction: number, type: number) {
    Masks[id] = ComponentMask.Faction | ComponentMask.Combat;
    Faction[id] = faction;
    UnitType[id] = type;
    Combat.hp[id] = 100;
    ConstructionProgress[id] = 0;
}

afterEach(() => {
    for (const id of [BARRACKS, ENEMY_BARRACKS]) {
        Masks[id] = 0; Faction[id] = 0; UnitType[id] = 0; Combat.hp[id] = 0; ConstructionProgress[id] = 0;
        Transform.x[id] = 0; Transform.y[id] = 0;
    }
    vi.restoreAllMocks();
});

describe('LockstepController.update', () => {
    it('does not deadlock on the first turns: turns below turnDelay need no remote packet', () => {
        const { controller } = makeController();
        const { peer, sent } = fakePeer();
        controller.initMultiplayer(peer, 0, 42);

        expect(controller.update(0)).toBe(true); // turn 0
        expect(controller.update(0)).toBe(true); // turn 1
        expect(controller.currentTurn).toBe(2);
        // Our turns 2 and 3 were sent without waiting for anything.
        expect(sentTurns(sent)).toEqual([2, 3]);
    });

    it('waits for the remote turn, still sending ahead, then runs both players in order', () => {
        const { game, controller } = makeController();
        const { peer, sent } = fakePeer();
        controller.initMultiplayer(peer, 1, 42); // guest
        controller.update(0);
        controller.update(0);

        expect(controller.update(0)).toBe(false); // turn 2: host packet missing
        expect(controller.currentTurn).toBe(2);
        // Waiting does not stop sending: our turn 4 went out anyway.
        expect(sentTurns(sent)).toEqual([2, 3, 4]);

        placeBuilding(BARRACKS, 0, 7);
        placeBuilding(ENEMY_BARRACKS, 1, 7);
        controller.queueLocalCommand({ type: 'TRAIN_UNIT', targetEntityId: ENEMY_BARRACKS, unitName: 'Fighter' });
        controller.handleRemoteTurnPacket({
            turn: 2,
            commands: [{ type: 'TRAIN_UNIT', playerIndex: 0, timestamp: 1, targetEntityId: BARRACKS, unitName: 'Fighter' }],
        });
        expect(controller.update(0)).toBe(true);
        expect(controller.currentTurn).toBe(3);
        // The guest's own order was scheduled for turn 5 (the first unsent turn).
        expect(game.queueUnit).toHaveBeenCalledTimes(1);
        expect(game.queueUnit).toHaveBeenCalledWith(BARRACKS, 'Fighter', 0);
    });

    it('disconnects after the wait timeout', () => {
        const { controller } = makeController();
        const { peer, raw } = fakePeer();
        controller.initMultiplayer(peer, 0, 1);
        controller.update(0);
        controller.update(0);
        const now = vi.spyOn(Date, 'now');
        now.mockReturnValue(1_000);
        controller.update(0);
        now.mockReturnValue(1_000 + 26_000);
        controller.update(0);
        expect(raw.disconnect).toHaveBeenCalled();
    });

    it('maps the packet checksum to the turn it sampled and reports a mismatch', () => {
        const onDesync = vi.fn();
        const { controller } = makeController({ onDesync });
        const { peer, sent } = fakePeer();
        controller.initMultiplayer(peer, 0, 7);
        controller.update(0); // samples turn 0 and sends it with turn 2

        const turn2 = sent.find(p => p.type === 'LOCKSTEP_TURN' && p.payload.turn === 2);
        const local = turn2?.type === 'LOCKSTEP_TURN' ? turn2.payload.stateChecksum : undefined;
        expect(local).toBe(controller.calculateStateChecksum());

        controller.handleRemoteTurnPacket({ turn: 2, commands: [], stateChecksum: local });
        expect(onDesync).not.toHaveBeenCalled();
    });

    it('calls onDesync when the sampled checksums differ', () => {
        const onDesync = vi.fn();
        const { controller } = makeController({ onDesync });
        const { peer } = fakePeer();
        controller.initMultiplayer(peer, 0, 7);
        controller.update(0);
        const local = controller.calculateStateChecksum();
        controller.handleRemoteTurnPacket({ turn: 2, commands: [], stateChecksum: (local + 1) >>> 0 });
        expect(onDesync).toHaveBeenCalledWith(expect.objectContaining({ turn: 0, localChecksum: local }));
    });

    it('still sends its checksum when the peer\'s checksum arrived first', () => {
        const onDesync = vi.fn();
        const { controller } = makeController({ onDesync });
        const { peer, sent } = fakePeer();
        controller.initMultiplayer(peer, 1, 7);
        const local = controller.calculateStateChecksum();
        // The peer's turn 2 (state at turn 0) lands before we sample turn 0.
        controller.handleRemoteTurnPacket({ turn: 2, commands: [], stateChecksum: local });
        controller.update(0); // samples turn 0, compares it, then sends turn 2

        const turn2 = sent.find(p => p.type === 'LOCKSTEP_TURN' && p.payload.turn === 2);
        const sentChecksum = turn2?.type === 'LOCKSTEP_TURN' ? turn2.payload.stateChecksum : undefined;
        expect(sentChecksum).toBe(local);
        expect(onDesync).not.toHaveBeenCalled();
    });

    it('resetTurnState starts a new match from turn 0 with empty queues', () => {
        const { controller } = makeController();
        const { peer } = fakePeer();
        controller.initMultiplayer(peer, 0, 3);
        controller.update(0);
        controller.update(0);
        controller.handleRemoteTurnPacket({ turn: 3, commands: [] });
        controller.resetTurnState();
        expect(controller.currentTurn).toBe(0);
        expect((controller as any).remoteCommandQueue.size).toBe(0);
        expect(controller.nextCommandTurn()).toBe(2);
    });

    it('two controllers exchanging packets advance in step and run the same commands', () => {
        const host = makeController();
        const guest = makeController();
        const hostPeer = fakePeer();
        const guestPeer = fakePeer();
        host.controller.initMultiplayer(hostPeer.peer, 0, 99);
        guest.controller.initMultiplayer(guestPeer.peer, 1, 99);

        placeBuilding(BARRACKS, 0, 7);
        placeBuilding(ENEMY_BARRACKS, 1, 7);
        host.controller.queueLocalCommand({ type: 'TRAIN_UNIT', targetEntityId: BARRACKS, unitName: 'Fighter' });
        guest.controller.queueLocalCommand({ type: 'TRAIN_UNIT', targetEntityId: ENEMY_BARRACKS, unitName: 'Archer' });

        const deliver = () => {
            for (const p of hostPeer.sent.splice(0)) if (p.type === 'LOCKSTEP_TURN') guest.controller.handleRemoteTurnPacket(p.payload);
            for (const p of guestPeer.sent.splice(0)) if (p.type === 'LOCKSTEP_TURN') host.controller.handleRemoteTurnPacket(p.payload);
        };
        for (let i = 0; i < 12; i++) {
            host.controller.update(0);
            guest.controller.update(0);
            deliver();
        }
        expect(host.controller.currentTurn).toBeGreaterThan(8);
        expect(Math.abs(host.controller.currentTurn - guest.controller.currentTurn)).toBeLessThanOrEqual(1);
        const order = (g: ReturnType<typeof makeGame>) => g.queueUnit.mock.calls.map(c => c.join(':'));
        expect(order(host.game)).toEqual([`${BARRACKS}:Fighter:0`, `${ENEMY_BARRACKS}:Archer:1`]);
        expect(order(guest.game)).toEqual(order(host.game));
    });
});

describe('LockstepController single-player turns', () => {
    it('runs queued orders on the next turn boundary and records them', () => {
        const { game, replay, controller } = makeController({ recording: true });
        placeBuilding(BARRACKS, 0, 7);
        controller.queueLocalCommand({ type: 'TRAIN_UNIT', targetEntityId: BARRACKS, unitName: 'Fighter' });
        expect(game.queueUnit).not.toHaveBeenCalled();

        controller.runLocalTurn(5);
        expect(game.queueUnit).toHaveBeenCalledWith(BARRACKS, 'Fighter', 0);
        expect(replay.recordTurn).toHaveBeenCalledWith(5, [expect.objectContaining({ type: 'TRAIN_UNIT', playerIndex: 0 })], 0);

        controller.runLocalTurn(6); // nothing pending: nothing recorded
        expect(replay.recordTurn).toHaveBeenCalledTimes(1);
    });

    it('stopMultiplayer drops orders still pending', () => {
        const { game, controller } = makeController();
        placeBuilding(BARRACKS, 0, 7);
        controller.queueLocalCommand({ type: 'TRAIN_UNIT', targetEntityId: BARRACKS, unitName: 'Fighter' });
        controller.stopMultiplayer();
        controller.runLocalTurn(0);
        expect(game.queueUnit).not.toHaveBeenCalled();
    });
});

describe('TRAIN_UNIT / CANCEL_TRAIN validation', () => {
    it('rejects unknown units, foreign, unfinished and non-production buildings', () => {
        const { game, controller } = makeController();
        placeBuilding(BARRACKS, 0, 7);
        placeBuilding(ENEMY_BARRACKS, 1, 7);
        const train = (targetEntityId: number, unitName: string) =>
            controller.executeCommand({ type: 'TRAIN_UNIT', playerIndex: 0, timestamp: 1, targetEntityId, unitName });

        train(BARRACKS, 'NotAUnit');
        train(ENEMY_BARRACKS, 'Fighter');
        ConstructionProgress[BARRACKS] = 0.5;
        train(BARRACKS, 'Fighter');
        ConstructionProgress[BARRACKS] = 0;
        UnitType[BARRACKS] = 11; // wall
        train(BARRACKS, 'Fighter');
        expect(game.queueUnit).not.toHaveBeenCalled();

        UnitType[BARRACKS] = 7;
        train(BARRACKS, 'Fighter');
        expect(game.queueUnit).toHaveBeenCalledWith(BARRACKS, 'Fighter', 0);
    });

    it('CANCEL_TRAIN only touches the issuer\'s buildings', () => {
        const { game, controller } = makeController();
        placeBuilding(ENEMY_BARRACKS, 1, 7);
        controller.executeCommand({ type: 'CANCEL_TRAIN', playerIndex: 0, timestamp: 1, targetEntityId: ENEMY_BARRACKS, slotIndex: 0 });
        expect(game.cancelQueueItem).not.toHaveBeenCalled();
        controller.executeCommand({ type: 'CANCEL_TRAIN', playerIndex: 1, timestamp: 1, targetEntityId: ENEMY_BARRACKS, slotIndex: 2 });
        expect(game.cancelQueueItem).toHaveBeenCalledWith(ENEMY_BARRACKS, 2);
    });
});

describe('routeGamePacket', () => {
    function targets(): GameNetTargets & Record<string, ReturnType<typeof vi.fn>> {
        return {
            handleRemoteTurnPacket: vi.fn(),
            displayChatMessage: vi.fn(),
            displayTacticalPing: vi.fn(),
            applyRemotePause: vi.fn(),
            showRemoteDesync: vi.fn(),
        };
    }

    it('dispatches in-match packets and ignores lobby ones', () => {
        const t = targets();
        expect(routeGamePacket({ type: 'LOCKSTEP_TURN', payload: { turn: 2, commands: [] } }, t)).toBe(true);
        expect(t.handleRemoteTurnPacket).toHaveBeenCalledWith({ turn: 2, commands: [] });
        expect(routeGamePacket({ type: 'PLAYER_PAUSE', isPaused: true, requestedBy: 'Bob' }, t)).toBe(true);
        expect(t.applyRemotePause).toHaveBeenCalledWith(true, 'Bob');
        expect(routeGamePacket({ type: 'GAME_START' } as unknown as NetworkPacket, t)).toBe(false);
    });
});


describe('LockstepController.calculateStateChecksum coverage', () => {
    function placeRendered(id: number) {
        Masks[id] = ComponentMask.Render | ComponentMask.Transform | ComponentMask.Faction | ComponentMask.Combat;
        Faction[id] = 0;
        UnitType[id] = 7;
        Combat.hp[id] = 100;
        Transform.x[id] = 100;
        Transform.y[id] = 100;
        ConstructionProgress[id] = 0;
    }

    it('changes with unit type, construction progress and PRNG state', () => {
        const { controller } = makeController();
        placeRendered(BARRACKS);
        seedSimulationRandom(123);
        const base = controller.calculateStateChecksum();
        expect(controller.calculateStateChecksum()).toBe(base);

        UnitType[BARRACKS] = 8;
        expect(controller.calculateStateChecksum()).not.toBe(base);
        UnitType[BARRACKS] = 7;

        ConstructionProgress[BARRACKS] = 50;
        expect(controller.calculateStateChecksum()).not.toBe(base);
        ConstructionProgress[BARRACKS] = 0;
        expect(controller.calculateStateChecksum()).toBe(base);

        seedSimulationRandom(456);
        expect(controller.calculateStateChecksum()).not.toBe(base);
        seedSimulationRandom(123);
        expect(controller.calculateStateChecksum()).toBe(base);
    });
});
