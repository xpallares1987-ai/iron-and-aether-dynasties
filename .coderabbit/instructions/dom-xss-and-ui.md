# DOM Security & `innerHTML` Guidelines (`src/ui/**`, `src/app/**`, `src/campaign/**`, `src/editor/**`)

When reviewing UI, HUD, modal, or editor modules:

- Flag any new use of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` that could introduce XSS or violate `scripts/check-innerhtml.mjs`.
- Prefer safe DOM APIs (`textContent`, `document.createElement`, `src/ui/dom.ts` helpers) and ensure all player/peer-supplied strings pass through `src/network/sanitize.ts`.
- Verify that number/date formatting in post-match analytics and HUD components uses explicit, deterministic locales (`en-US`) rather than implicit host defaults.
