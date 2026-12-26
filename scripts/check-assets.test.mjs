import { describe, expect, it } from 'vitest';
import { extractAssetPaths, findMissingAssets } from './check-assets.mjs';

describe('check-assets', () => {
    it('extracts static /assets and /portraits paths and ignores comments', () => {
        const src = [
            "const a = '/assets/fighter.jpg';",
            'const b = "/portraits/lich.jpg";',
            '// const ignored = "/assets/missing_comment.jpg";',
            '/*',
            ' const ignoredBlock = "/portraits/missing_block.jpg";',
            '*/',
            'const c = `/assets/tree.jpg`;',
        ].join('\n');
        expect(extractAssetPaths(src).sort()).toEqual([
            '/assets/fighter.jpg',
            '/assets/tree.jpg',
            '/portraits/lich.jpg',
        ]);
    });

    it('verifies every asset referenced in the repository exists under public/', () => {
        const { totalUniqueRefs, missing } = findMissingAssets();
        expect(totalUniqueRefs).toBeGreaterThan(0);
        expect(missing).toEqual([]);
    });
});
