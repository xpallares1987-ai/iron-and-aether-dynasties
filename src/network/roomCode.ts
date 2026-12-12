/**
 * Namespace for PeerJS broker ids. Changing it breaks interop with builds that
 * used the old prefix (host and joiner must run the same build).
 */
export const PEER_ID_PREFIX = 'iron-aether-';

const MAX_ROOM_CODE_LENGTH = 32;

/** Normalizes a user-typed room code to the [a-z0-9] alphabet accepted by the broker. */
export function sanitizeRoomCode(code: string): string {
    return code.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, MAX_ROOM_CODE_LENGTH);
}

/** Broker peer id for a room code (host registers it, joiner connects to it). */
export function toPeerId(code: string): string {
    return `${PEER_ID_PREFIX}${sanitizeRoomCode(code)}`;
}
