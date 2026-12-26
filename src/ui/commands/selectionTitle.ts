import { lucideIcon } from '../dom';
import { refreshIcons } from '../IconHelper';

/**
 * Safely updates the selection header with a Lucide icon and plain text label
 * without using innerHTML. Caches on `data-raw` to avoid redundant DOM churn.
 */
export function setSelectionTitle(
    el: HTMLElement,
    icon: string,
    text: string,
    iconColor?: string,
): void {
    const signature = `${icon}|${iconColor ?? ''}|${text}`;
    if (el.getAttribute('data-raw') === signature) return;
    el.setAttribute('data-raw', signature);
    const style = iconColor
        ? `margin-right: 5px; color: ${iconColor};`
        : 'margin-right: 5px;';
    el.replaceChildren(
        lucideIcon(icon, style),
        document.createTextNode(` ${text}`),
    );
    refreshIcons(el);
}
