import { simulationRandom } from '../../../../src/core/DeterministicRandom';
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

/** Generated codes are 8 chars: 40 bits of entropy over the 32-char alphabet. */
export const ROOM_CODE_LENGTH = 8;

/** Unambiguous alphabet (no 0/O/1/I/L); 32 chars, so a random byte masked to
 * 5 bits indexes it uniformly with no modulo bias. */
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a room code from crypto.getRandomValues. The code is the only
 * credential protecting a hosted room on the public PeerJS broker, so it must
 * be neither short nor predictable (the previous 4-char simulationRandom code had
 * ~20 bits and was enumerable).
 */
export function generateRoomCode(length: number = ROOM_CODE_LENGTH): string {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    let code = '';
    for (const byte of bytes) {
        code += ROOM_CODE_ALPHABET[byte & 31];
    }
    return code;
}
