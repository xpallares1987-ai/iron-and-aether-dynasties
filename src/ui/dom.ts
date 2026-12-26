/**
 * Safe DOM & SVG element builders — zero innerHTML sinks.
 */

export type DomChild = Node | string | number | null | undefined | false;

export interface DomProps {
    id?: string;
    className?: string;
    style?: string;
    title?: string;
    type?: string;
    src?: string;
    alt?: string;
    disabled?: boolean;
    value?: string;
    min?: string;
    max?: string;
    role?: string;
    attrs?: Record<string, string>;
    onClick?: (ev: MouseEvent) => void;
}

export function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props?: DomProps | null,
    ...children: DomChild[]
): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (props) {
        if (props.id) el.id = props.id;
        if (props.className) el.className = props.className;
        if (props.style) el.style.cssText = props.style;
        if (props.title) el.title = props.title;
        if (props.role) el.setAttribute('role', props.role);
        if (props.type && 'type' in el) (el as HTMLButtonElement | HTMLInputElement).type = props.type;
        if (props.src && 'src' in el) (el as HTMLImageElement).src = props.src;
        if (props.alt && 'alt' in el) (el as HTMLImageElement).alt = props.alt;
        if (props.disabled !== undefined && 'disabled' in el) (el as HTMLButtonElement).disabled = props.disabled;
        if (props.value !== undefined && 'value' in el) (el as HTMLInputElement).value = props.value;
        if (props.min !== undefined && 'min' in el) (el as HTMLInputElement).min = props.min;
        if (props.max !== undefined && 'max' in el) (el as HTMLInputElement).max = props.max;
        if (props.attrs) {
            for (const [k, v] of Object.entries(props.attrs)) {
                el.setAttribute(k, v);
            }
        }
        if (props.onClick) {
            el.addEventListener('click', props.onClick as EventListener);
        }
    }
    for (const child of children) {
        if (child === null || child === undefined || child === false) continue;
        if (typeof child === 'string' || typeof child === 'number') {
            el.appendChild(document.createTextNode(String(child)));
        } else {
            el.appendChild(child);
        }
    }
    return el;
}

export function lucideIcon(name: string, style?: string): HTMLElement {
    return h('i', { attrs: { 'data-lucide': name }, style });
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svgNode<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    style?: string,
): SVGElementTagNameMap[K] {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    if (style) el.setAttribute('style', style);
    return el;
}
