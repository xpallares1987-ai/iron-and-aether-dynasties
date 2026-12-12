import { describe, expect, it } from 'vitest';
import { compare, countSinks } from './check-innerhtml.mjs';

describe('check-innerhtml', () => {
    it('counts assignment, append and adjacent sinks but not comparisons', () => {
        const src = [
            'el.innerHTML = `<b>${x}</b>`;',
            'el.innerHTML += row;',
            'el.insertAdjacentHTML("beforeend", html);',
            'if (el.innerHTML === "") {}',
            'const s = el.innerHTML;',
        ].join('\n');
        expect(countSinks(src)).toBe(3);
    });

    it('ignores commented-out sinks', () => {
        const src = ['// el.innerHTML = a;', '/*', ' el.innerHTML = b;', '*/', 'el.textContent = c;'].join('\n');
        expect(countSinks(src)).toBe(0);
    });

    it('flags growth and new files, allows reductions', () => {
        const { regressions, improvements } = compare(
            { 'src/a.ts': 3, 'src/new.ts': 1, 'src/c.ts': 1 },
            { 'src/a.ts': 2, 'src/b.ts': 4, 'src/c.ts': 2 },
        );
        expect(regressions.map(r => r.file).sort()).toEqual(['src/a.ts', 'src/new.ts']);
        expect(improvements.map(r => r.file).sort()).toEqual(['src/b.ts', 'src/c.ts']);
    });
});
