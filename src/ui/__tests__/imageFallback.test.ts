import { describe, it, expect } from 'vitest';
import { applyImageFallback, MISSING_IMAGE_PLACEHOLDER } from '../imageFallback';

describe('applyImageFallback', () => {
    it('swaps a broken image for the placeholder', () => {
        const img = { src: '/assets/orc.webp', dataset: {} as DOMStringMap };
        expect(applyImageFallback(img)).toBe(true);
        expect(img.src).toBe(MISSING_IMAGE_PLACEHOLDER);
    });

    it('does it only once, so a failing placeholder cannot loop', () => {
        const img = { src: '/assets/orc.webp', dataset: {} as DOMStringMap };
        applyImageFallback(img);
        img.src = 'broken-again';
        expect(applyImageFallback(img)).toBe(false);
        expect(img.src).toBe('broken-again');
    });

    it('builds a valid SVG data URI', () => {
        expect(MISSING_IMAGE_PLACEHOLDER.startsWith('data:image/svg+xml,')).toBe(true);
        expect(decodeURIComponent(MISSING_IMAGE_PLACEHOLDER)).toContain('<svg');
    });
});
