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

/**
 * Applies a CSS declaration list via CSSStyleDeclaration.setProperty (CSP style-src 'self' safe).
 */
export function applyStyleDeclarations(el: HTMLElement, declarations: string): void {
    for (const part of declarations.split(';')) {
        const colonIdx = part.indexOf(':');
        if (colonIdx <= 0) continue;
        const prop = part.slice(0, colonIdx).trim();
        let value = part.slice(colonIdx + 1).trim();
        if (!prop || !value) continue;
        let priority = '';
        if (value.endsWith('!important')) {
            value = value.slice(0, -'!important'.length).trim();
            priority = 'important';
        }
        if (typeof el.style.setProperty === 'function') {
            el.style.setProperty(prop, value, priority);
        } else {
            const camel = prop.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
            (el.style as unknown as Record<string, string>)[camel] = value;
        }
    }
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
        if (props.style) applyStyleDeclarations(el, props.style);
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

/**
 * Serializes `data` as formatted JSON and triggers a browser file download
 * with a sanitized filename (`<sanitizedName>.<extension>`).
 */
export function downloadJsonFile(data: unknown, rawName: string, extension: string, fallbackName = 'export'): void {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const sanitized = (rawName || fallbackName).toLowerCase().replace(/[^a-z0-9]/g, '_');
    const ext = extension.replace(/^\.+/, '');
    a.download = `${sanitized || fallbackName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
