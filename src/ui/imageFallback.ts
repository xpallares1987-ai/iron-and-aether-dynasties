/**
 * Many unit, building and commander pictures are referenced before their art exists.
 * Instead of a broken-image icon, a missing <img> shows a neutral placeholder.
 */
export const MISSING_IMAGE_PLACEHOLDER =
    'data:image/svg+xml,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
        '<rect width="64" height="64" rx="6" fill="#1f2937"/>' +
        '<rect x="3" y="3" width="58" height="58" rx="4" fill="none" stroke="#4b5563" stroke-width="2"/>' +
        '<text x="32" y="42" font-family="serif" font-size="30" text-anchor="middle" fill="#9ca3af">?</text>' +
        '</svg>',
    );

/** Minimal shape of an <img> this needs, so it can be tested without a DOM. */
export interface ImageLike {
    src: string;
    dataset: DOMStringMap;
}

/** Swaps a failed image for the placeholder once; returns whether it did. */
export function applyImageFallback(img: ImageLike): boolean {
    if (img.dataset.missingImage === '1') return false;
    img.dataset.missingImage = '1';
    img.src = MISSING_IMAGE_PLACEHOLDER;
    return true;
}

/**
 * Image load errors do not bubble, so this listens in the capture phase. It covers
 * every <img> on the page, including ones created later from innerHTML.
 */
export function installImageFallback(target: Pick<Window, 'addEventListener'> = window): void {
    target.addEventListener(
        'error',
        (event) => {
            const el = event.target;
            if (el instanceof HTMLImageElement) applyImageFallback(el);
        },
        true,
    );
}
