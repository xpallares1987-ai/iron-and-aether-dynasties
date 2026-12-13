import type { ChatMessagePayload, LockstepTurnPayload, NetworkPacket, TacticalPingPayload } from './NetworkTypes';

/**
 * What an in-match packet can act on. Kept as a narrow interface so the
 * routing is testable without a Game (or a DOM).
 */
export interface GameNetTargets {
    handleRemoteTurnPacket(payload: LockstepTurnPayload): void;
    displayChatMessage(payload: ChatMessagePayload): void;
    displayTacticalPing(payload: TacticalPingPayload): void;
    /** The peer paused or resumed the match. */
    applyRemotePause(isPaused: boolean, requestedBy: string): void;
    /** The peer reports a desync it detected. */
    showRemoteDesync(turn: number): void;
}

/**
 * Routes a packet that arrived while a match is running. Returns false for
 * lobby-only packets (lobby state, slots, map transfer, game start), which
 * are ignored once the match has started: a late GAME_START must never
 * restart the match under the players' feet.
 */
export function routeGamePacket(packet: NetworkPacket, targets: GameNetTargets): boolean {
    switch (packet.type) {
        case 'LOCKSTEP_TURN':
            targets.handleRemoteTurnPacket(packet.payload);
            return true;
        case 'CHAT_MESSAGE':
            targets.displayChatMessage(packet.payload);
            return true;
        case 'TACTICAL_PING':
            targets.displayTacticalPing(packet.payload);
            return true;
        case 'PLAYER_PAUSE':
            targets.applyRemotePause(packet.isPaused, packet.requestedBy);
            return true;
        case 'DESYNC_DETECTED':
            targets.showRemoteDesync(packet.payload.turn);
            return true;
        default:
            return false;
    }
}
