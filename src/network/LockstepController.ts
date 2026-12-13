import type { Game } from '../Game';
import type { PeerConnection } from './PeerConnection';
import type { NetworkCommand, LockstepTurnPayload, DesyncReportPayload } from './NetworkTypes';
import type { ReplayManager } from '../replay/ReplayManager';
import { Transform, Combat, Faction, ComponentMask, Masks, MAX_ENTITIES } from '../ecs/Components';
import { GameConfig } from '../config/GameConfig';
import { resetSimulationRandom, seedSimulationRandom } from '../core/DeterministicRandom';

/**
 * Fixed simulation ticks per lockstep turn. The game runs logic at 60 Hz, so
 * three ticks make the 50 ms turn. Turns are counted in ticks rather than
 * frames: every peer runs exactly this many updateLogic() calls per turn,
 * whatever its frame rate, which is what keeps lockstep in sync.
 */
export const LOCKSTEP_TICKS_PER_TURN = 3;

export interface LockstepCallbacks {
    onDesync?: (report: DesyncReportPayload) => void;
    onLagStateChanged?: (isLagging: boolean, waitingFor: string) => void;
    onGameOver?: (winnerIndex: number) => void;
}

export class LockstepController {
    public game: Game;
    public peerConn: PeerConnection | null = null;
    public replayManager: ReplayManager;
    public isMultiplayerActive: boolean = false;
    public localPlayerIndex: number = 0; // 0 for Host, 1 for Guest

    public currentTurn: number = 0;
    /** Seed shared by both peers for this match (0 when not in multiplayer). */
    public matchSeed: number = 0;
    public turnDurationMs: number = 50; // 20 ticks/second
    public turnDelay: number = 2; // Input buffer lead turns (100ms)

    private localCommandQueue: Map<number, NetworkCommand[]> = new Map();
    private remoteCommandQueue: Map<number, NetworkCommand[]> = new Map();
    private remoteChecksums: Map<number, number> = new Map();

    private isWaitingForRemote: boolean = false;
    private waitStartTime: number = 0;
    private maxWaitTimeoutMs: number = 25000; // 25s timeout for disconnect
    private callbacks: LockstepCallbacks;

    constructor(game: Game, replayManager: ReplayManager, callbacks: LockstepCallbacks = {}) {
        this.game = game;
        this.replayManager = replayManager;
        this.callbacks = callbacks;
    }

    public initMultiplayer(peerConn: PeerConnection, localIndex: number, randomSeed: number) {
        this.peerConn = peerConn;
        this.localPlayerIndex = localIndex;
        this.isMultiplayerActive = true;
        this.currentTurn = 0;
        this.localCommandQueue.clear();
        this.remoteCommandQueue.clear();
        this.remoteChecksums.clear();
        this.isWaitingForRemote = false;
        this.matchSeed = randomSeed;

        // Seed the simulation PRNG for deterministic lockstep. Consumers
        // import simulationRandom(); the global Math.random is not touched.
        seedSimulationRandom(randomSeed);
    }

    public stopMultiplayer() {
        this.isMultiplayerActive = false;
        this.matchSeed = 0;
        resetSimulationRandom();
        this.peerConn = null;
        this.localCommandQueue.clear();
        this.remoteCommandQueue.clear();
        this.remoteChecksums.clear();
    }

    /**
     * Queue a local player command for future turn (turn + turnDelay).
     */
    public queueLocalCommand(cmd: Omit<NetworkCommand, 'playerIndex' | 'timestamp'>) {
        const targetTurn = this.currentTurn + this.turnDelay;
        const fullCmd: NetworkCommand = {
            ...cmd,
            playerIndex: this.localPlayerIndex,
            timestamp: Date.now()
        };

        if (!this.localCommandQueue.has(targetTurn)) {
            this.localCommandQueue.set(targetTurn, []);
        }
        this.localCommandQueue.get(targetTurn)!.push(fullCmd);
    }

    /**
     * Called when a turn packet is received from the remote peer.
     */
    public handleRemoteTurnPacket(payload: LockstepTurnPayload) {
        const turn = payload.turn;
        if (turn < this.currentTurn) return; // Already executed; can never be applied.
        // The remote peer is exactly one player. Derive its index from our
        // role instead of trusting the playerIndex claimed inside each
        // command, so a modified guest cannot issue orders as the host
        // (or vice versa).
        const expectedRemoteIndex = this.localPlayerIndex === 0 ? 1 : 0;
        const received = payload.commands || [];
        const commands = received.filter(cmd => cmd.playerIndex === expectedRemoteIndex);
        if (commands.length !== received.length) {
            console.warn('[LockstepController] Dropped remote commands with spoofed playerIndex.');
        }
        this.remoteCommandQueue.set(turn, commands);
        if (payload.stateChecksum !== undefined) {
            this.remoteChecksums.set(turn, payload.stateChecksum);
        }
    }

    /**
     * Advance lockstep simulation if both players' commands for the current turn are present.
     * Returns true if a simulation turn executed, false if waiting.
     * Game calls this once every LOCKSTEP_TICKS_PER_TURN fixed ticks, before
     * the first tick of the turn (see Game.advanceSimulationTick).
     */
    public update(_dt: number): boolean {
        if (!this.isMultiplayerActive) {
            return true; // Singleplayer runs free
        }

        // Check if remote commands for current turn are ready
        const hasRemote = this.remoteCommandQueue.has(this.currentTurn);
        if (!hasRemote) {
            if (!this.isWaitingForRemote) {
                this.isWaitingForRemote = true;
                this.waitStartTime = Date.now();
                if (this.callbacks.onLagStateChanged) {
                    this.callbacks.onLagStateChanged(true, this.localPlayerIndex === 0 ? 'Guest' : 'Host');
                }
            } else {
                // Check for timeout
                if (Date.now() - this.waitStartTime > this.maxWaitTimeoutMs) {
                    console.error('[LockstepController] Remote peer timed out.');
                    this.peerConn?.disconnect();
                }
            }
            return false; // Pause simulation until packet arrives
        }

        // If we were lagging, clear lag screen
        if (this.isWaitingForRemote) {
            this.isWaitingForRemote = false;
            if (this.callbacks.onLagStateChanged) {
                this.callbacks.onLagStateChanged(false, '');
            }
        }

        // 1. Send our scheduled local commands for future turn if not sent
        const outgoingCommands = this.localCommandQueue.get(this.currentTurn) || [];
        const stateChecksum = this.currentTurn % 50 === 0 ? this.calculateStateChecksum() : undefined;

        this.peerConn?.sendPacket({
            type: 'LOCKSTEP_TURN',
            payload: {
                turn: this.currentTurn,
                commands: outgoingCommands,
                stateChecksum
            }
        });

        // 2. Combine and execute all commands for current turn
        const localCommands = this.localCommandQueue.get(this.currentTurn) || [];
        const remoteCommands = this.remoteCommandQueue.get(this.currentTurn) || [];
        const allCommands = [...localCommands, ...remoteCommands];

        for (const cmd of allCommands) {
            this.executeCommand(cmd);
        }

        // 3. Record in Replay
        if (this.replayManager.isRecording) {
            this.replayManager.recordTurn(this.currentTurn, allCommands, this.game.gameTime * 1000);
        }

        // 4. Verify state checksum if available
        if (this.remoteChecksums.has(this.currentTurn) && stateChecksum !== undefined) {
            const remoteChecksum = this.remoteChecksums.get(this.currentTurn)!;
            if (remoteChecksum !== stateChecksum) {
                console.warn(`[Lockstep] Desync detected on turn ${this.currentTurn}! Local: ${stateChecksum}, Remote: ${remoteChecksum}`);
                const report: DesyncReportPayload = {
                    turn: this.currentTurn,
                    localChecksum: stateChecksum,
                    remoteChecksum: remoteChecksum,
                    localEntitiesCount: this.countActiveEntities()
                };
                if (this.callbacks.onDesync) this.callbacks.onDesync(report);
            }
            this.remoteChecksums.delete(this.currentTurn);
        }

        // Clean up processed turn
        this.localCommandQueue.delete(this.currentTurn);
        this.remoteCommandQueue.delete(this.currentTurn);

        // Advance turn counter
        this.currentTurn++;
        return true;
    }

    /** True when the entity exists and belongs to the given player's faction. */
    private isOwnedBy(entityId: number, playerIndex: number): boolean {
        return entityId >= 0 && entityId < MAX_ENTITIES
            && (Masks[entityId] & ComponentMask.Faction) !== 0
            && Faction[entityId] === playerIndex;
    }

    /**
     * Validates and deducts a command cost from the issuing player's resource
     * pool (faction 0: player pool, faction 1: AI/guest pool, mirroring
     * Game.queueUnit). Returns false without deducting when unaffordable.
     */
    private trySpend(playerIndex: number, cost: CommandCost): boolean {
        const g = this.game;
        if (playerIndex === 0) {
            if (g.resources < cost.gold || g.wood < cost.wood || g.stone < cost.stone || g.food < cost.food) return false;
            g.resources -= cost.gold; g.wood -= cost.wood; g.stone -= cost.stone; g.food -= cost.food;
        } else {
            if (g.aiResources < cost.gold || g.aiWood < cost.wood || g.aiStone < cost.stone || g.aiFood < cost.food) return false;
            g.aiResources -= cost.gold; g.aiWood -= cost.wood; g.aiStone -= cost.stone; g.aiFood -= cost.food;
        }
        return true;
    }

    /**
     * Dispatch deterministic network command to the ECS RTS engine.
     *
     * The issuing player is never trusted beyond its role: entity orders only
     * affect entities of the issuer's faction, structure/hero creation is
     * allowlisted and paid for, and hero spells cannot be triggered remotely
     * (castHeroAbility acts on the locally selected hero).
     */
    public executeCommand(cmd: NetworkCommand) {
        if (cmd.playerIndex !== 0 && cmd.playerIndex !== 1) return;
        switch (cmd.type) {
            case 'MOVE':
                if (cmd.entityIds && cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    for (const id of cmd.entityIds) {
                        if (this.isOwnedBy(id, cmd.playerIndex) && (Masks[id] & ComponentMask.Transform)) {
                            Transform.x[id] = cmd.targetX;
                            Transform.y[id] = cmd.targetY;
                        }
                    }
                }
                break;

            case 'CAST_SPELL':
                // castHeroAbility casts for the locally selected faction-0
                // hero; a remote command must never trigger it. In replay /
                // single-player there is no remote peer, so keep old behaviour.
                if (cmd.spellName && (!this.isMultiplayerActive || cmd.playerIndex === this.localPlayerIndex)) {
                    this.game.combatManager.castHeroAbility(cmd.spellName as any);
                }
                break;

            case 'BUILD_STRUCTURE': {
                if (!cmd.buildingType || cmd.targetX === undefined || cmd.targetY === undefined) break;
                const cost = buildingCommandCost(cmd.buildingType);
                if (!cost) {
                    console.warn('[LockstepController] Rejected BUILD_STRUCTURE with non-structure type:', cmd.buildingType);
                    break;
                }
                if (!this.trySpend(cmd.playerIndex, cost)) break;
                this.game.combatManager.spawnPlacedEntity({
                    type: cmd.buildingType,
                    faction: cmd.playerIndex,
                    x: cmd.targetX,
                    y: cmd.targetY
                });
                break;
            }

            case 'BUY_HERO': {
                if (cmd.unitType === undefined || cmd.targetX === undefined || cmd.targetY === undefined) break;
                if (!this.trySpend(cmd.playerIndex, HERO_COMMAND_COST)) break;
                this.game.combatManager.spawnPlacedEntity({
                    type: 'Hero',
                    unitTypeNumber: cmd.unitType,
                    faction: cmd.playerIndex,
                    x: cmd.targetX,
                    y: cmd.targetY
                });
                break;
            }

            case 'USE_ITEM':
                if (cmd.slotIndex !== undefined && cmd.entityIds && cmd.entityIds[0] !== undefined
                    && this.isOwnedBy(cmd.entityIds[0], cmd.playerIndex)) {
                    this.game.heroManager.useItem(cmd.entityIds[0], cmd.slotIndex);
                }
                break;
        }
    }

    /**
     * Compute a deterministic CRC32-like fast checksum across all active units, healths, and resources.
     */
    public calculateStateChecksum(): number {
        let hash = 0x811c9dc5;
        const prime = 0x01000193;

        // Hash resources
        hash = (hash ^ Math.floor(this.game.resources)) * prime;
        hash = (hash ^ Math.floor(this.game.wood)) * prime;

        // Hash entities
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if ((Masks[i] & ComponentMask.Render) && (Masks[i] & ComponentMask.Transform)) {
                const x = Math.round(Transform.x[i]);
                const y = Math.round(Transform.y[i]);
                const hp = Math.round(Combat.hp[i]);
                const fac = Faction[i];

                hash = (hash ^ (i & 0xff)) * prime;
                hash = (hash ^ (x & 0xffff)) * prime;
                hash = (hash ^ (y & 0xffff)) * prime;
                hash = (hash ^ (hp & 0xffff)) * prime;
                hash = (hash ^ (fac & 0xf)) * prime;
            }
        }
        return hash >>> 0;
    }

    private countActiveEntities(): number {
        let count = 0;
        for (let i = 0; i < MAX_ENTITIES; i++) {
            if (Masks[i] & ComponentMask.Render) count++;
        }
        return count;
    }

}

interface CommandCost {
    gold: number;
    wood: number;
    stone: number;
    food: number;
}

type PartialCost = { gold?: number; wood?: number; stone?: number; food?: number };

function normalizeCost(cost: PartialCost): CommandCost {
    return {
        gold: cost.gold ?? 0,
        wood: cost.wood ?? 0,
        stone: cost.stone ?? 0,
        food: cost.food ?? 0,
    };
}

/** Hero purchase price: the shared hero-tier entry (all heroes cost the same). */
const HERO_COMMAND_COST: CommandCost = normalizeCost(GameConfig.costs.units.paladin);

/**
 * Allowlisted BUILD_STRUCTURE types (the `bld_*` cases of spawnPlacedEntity)
 * mapped to their GameConfig building cost. Anything else — units, heroes,
 * creeps, or strings that would fall into spawnPlacedEntity's substring
 * default — is rejected, so a peer cannot spawn arbitrary entities for free.
 * `bld_townhall` has no config entry; it is priced as a Keep (town-hall tier).
 */
const BUILDING_COST_ALIASES: Record<string, PartialCost> = {
    bld_townhall: GameConfig.costs.buildings.keep,
    bld_workshop: GameConfig.costs.buildings.siege_workshop,
    bld_lumbermill: GameConfig.costs.buildings.lumber_mill,
    bld_cannon_tower: GameConfig.costs.upgrades.cannonTower,
    bld_magic_tower: GameConfig.costs.upgrades.magicTower,
};

function buildingCommandCost(buildingType: string): CommandCost | null {
    const alias = BUILDING_COST_ALIASES[buildingType];
    if (alias) return normalizeCost(alias);
    if (!buildingType.startsWith('bld_')) return null;
    const buildings = GameConfig.costs.buildings as Record<string, PartialCost>;
    const cost = buildings[buildingType.slice('bld_'.length)];
    return cost ? normalizeCost(cost) : null;
}
