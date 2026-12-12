import { describe, expect, it } from 'vitest';
import { PEER_ID_PREFIX, ROOM_CODE_LENGTH, generateRoomCode, sanitizeRoomCode, toPeerId } from '../roomCode';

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

describe('generateRoomCode', () => {
    it('generates 8-character codes from the unambiguous alphabet', () => {
        for (let i = 0; i < 50; i++) {
            const code = generateRoomCode();
            expect(code).toHaveLength(ROOM_CODE_LENGTH);
            expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/);
        }
    });

    it('does not repeat itself (crypto-backed, 40 bits)', () => {
        const codes = new Set(Array.from({ length: 200 }, () => generateRoomCode()));
        expect(codes.size).toBe(200);
    });

    it('round-trips through sanitize/toPeerId', () => {
        const code = generateRoomCode();
        expect(toPeerId(code)).toBe(`${PEER_ID_PREFIX}${code.toLowerCase()}`);
    });
});
