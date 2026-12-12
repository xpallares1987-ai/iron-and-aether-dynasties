import { describe, expect, it } from 'vitest';
import { PEER_ID_PREFIX, sanitizeRoomCode, toPeerId } from '../roomCode';

describe('roomCode', () => {
    it('normalizes case, whitespace and punctuation', () => {
        expect(sanitizeRoomCode('  Ab-3 9! ')).toBe('ab39');
    });

    it('strips markup and caps the length', () => {
        expect(sanitizeRoomCode('<img src=x onerror=alert(1)>')).toBe('imgsrcxonerroralert1');
        expect(sanitizeRoomCode('x'.repeat(100))).toHaveLength(32);
    });

    it('builds host and joiner ids identically from the same code', () => {
        expect(toPeerId('WXYZ')).toBe(`${PEER_ID_PREFIX}wxyz`);
        expect(toPeerId(' wx-yz ')).toBe(toPeerId('WXYZ'));
    });

    it('uses the renamed project prefix', () => {
        expect(PEER_ID_PREFIX).toBe('iron-aether-');
    });
});
