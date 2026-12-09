import type { Game } from '../Game';
import type { PeerConnection } from './PeerConnection';
import type { NetworkCommand, LockstepTurnPayload, DesyncReportPayload } from './NetworkTypes';
import type { ReplayManager } from '../replay/ReplayManager';
import { Transform, Combat, Faction, ComponentMask, Masks, MAX_ENTITIES } from '../ecs/Components';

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

        // Seed game's PRNG for deterministic simulation
        this.seedRandom(randomSeed);
    }

    public stopMultiplayer() {
        this.isMultiplayerActive = false;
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
        this.remoteCommandQueue.set(turn, payload.commands || []);
        if (payload.stateChecksum !== undefined) {
            this.remoteChecksums.set(turn, payload.stateChecksum);
        }
    }

    /**
     * Advance lockstep simulation if both players' commands for the current turn are present.
     * Returns true if a simulation turn executed, false if waiting.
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

    /**
     * Dispatch deterministic network command to the ECS RTS engine.
     */
    public executeCommand(cmd: NetworkCommand) {
        switch (cmd.type) {
            case 'MOVE':
                if (cmd.entityIds && cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    for (const id of cmd.entityIds) {
                        if (id >= 0 && id < MAX_ENTITIES && (Masks[id] & ComponentMask.Transform)) {
                            Transform.x[id] = cmd.targetX;
                            Transform.y[id] = cmd.targetY;
                        }
                    }
                }
                break;

            case 'CAST_SPELL':
                if (cmd.spellName) {
                    this.game.combatManager.castHeroAbility(cmd.spellName as any);
                }
                break;

            case 'BUILD_STRUCTURE':
                if (cmd.buildingType && cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    this.game.combatManager.spawnPlacedEntity({
                        type: cmd.buildingType,
                        faction: cmd.playerIndex,
                        x: cmd.targetX,
                        y: cmd.targetY
                    });
                }
                break;

            case 'BUY_HERO':
                if (cmd.unitType !== undefined && cmd.targetX !== undefined && cmd.targetY !== undefined) {
                    this.game.combatManager.spawnPlacedEntity({
                        type: 'Hero',
                        unitTypeNumber: cmd.unitType,
                        faction: cmd.playerIndex,
                        x: cmd.targetX,
                        y: cmd.targetY
                    });
                }
                break;

            case 'USE_ITEM':
                if (cmd.slotIndex !== undefined && cmd.entityIds && cmd.entityIds[0] !== undefined) {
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

    private seedRandom(seed: number) {
        let s = seed % 2147483647;
        if (s <= 0) s += 2147483646;
        Math.random = () => {
            s = (s * 16807) % 2147483647;
            return (s - 1) / 2147483646;
        };
    }
}
