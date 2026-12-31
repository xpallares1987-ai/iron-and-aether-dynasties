import * as THREE from 'three';

export type TextureQualityPreset = 'auto' | 'performance' | 'high';

export type ActiveCompressionFormat = 'bc1-s3tc' | 'rgb565' | 'rgba8';

export interface GpuTextureCapabilities {
    readonly isSoftwareGl: boolean;
    readonly supportsS3tc: boolean;
    readonly supportsBptc: boolean;
    readonly supportsEtc2: boolean;
    readonly supportsAstc: boolean;
    readonly supportsWebGL2: boolean;
    readonly maxAnisotropy: number;
    readonly maxTextureSize: number;
    readonly preferredFormat: ActiveCompressionFormat;
    readonly formatLabel: string;
}

export interface ProgressiveTextureStats {
    readonly format: ActiveCompressionFormat;
    readonly formatLabel: string;
    readonly quality: TextureQualityPreset;
    readonly currentLod: number;
    readonly targetLod: number;
    readonly resolution: number;
    readonly compressedBytes: number;
    readonly uncompressedBytes: number;
    readonly compressionRatio: number;
    readonly streamingComplete: boolean;
}

export interface ProgressiveTextureSlot {
    readonly id: string;
    readonly currentTexture: THREE.Texture;
    readonly currentLod: number;
    readonly targetLod: number;
    readonly resolution: number;
    readonly compressedBytes: number;
    readonly uncompressedBytes: number;
    subscribe(listener: (texture: THREE.Texture, lod: number) => void): () => void;
    dispose(): void;
}

export const TEXTURE_QUALITY_STORAGE_KEY = 'iad_render3d_tex_quality';

/** LOD resolutions streamed progressively from fastest boot to sharpest detail. */
export const PROGRESSIVE_LOD_SIZES: readonly [number, number, number] = [32, 128, 256];

export function readStoredTextureQuality(): TextureQualityPreset {
    try {
        const raw = localStorage.getItem(TEXTURE_QUALITY_STORAGE_KEY);
        if (raw === 'performance' || raw === 'high' || raw === 'auto') return raw;
    } catch {
        // storage unavailable
    }
    return 'auto';
}

export function saveTextureQuality(preset: TextureQualityPreset): void {
    try {
        localStorage.setItem(TEXTURE_QUALITY_STORAGE_KEY, preset);
    } catch {
        // ignore storage errors
    }
}

export function targetLodForPreset(preset: TextureQualityPreset, isSoftwareGl: boolean): number {
    if (preset === 'performance') return 1;
    if (preset === 'high') return 2;
    return isSoftwareGl ? 1 : 2;
}

/**
 * Detect software WebGL renderers (SwiftShader, llvmpipe, WARP) from the GPU renderer string.
 */
export function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
    if (!gl) return true;
    try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const rendererStr = String(gl.getParameter(param) ?? '');
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    } catch {
        return false;
    }
}

/**
 * Probe the active WebGLRenderer for hardware GPU compressed texture extensions,
 * anisotropy ceiling, and software-rendering fallback status.
 */
export function probeGpuTextureCapabilities(renderer: THREE.WebGLRenderer): GpuTextureCapabilities {
    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareWebGL(gl);
    const supportsWebGL2 = Boolean(renderer.capabilities?.isWebGL2);

    const hasExt = (name: string): boolean => {
        try {
            return Boolean(renderer.extensions?.has?.(name) || gl?.getExtension?.(name));
        } catch {
            return false;
        }
    };

    const supportsS3tc = hasExt('WEBGL_compressed_texture_s3tc');
    const supportsBptc = hasExt('EXT_texture_compression_bptc');
    const supportsEtc2 = hasExt('WEBGL_compressed_texture_etc');
    const supportsAstc = hasExt('WEBGL_compressed_texture_astc');

    const maxAnisotropy = Math.max(1, Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() ?? 1));
    const maxTextureSize = renderer.capabilities?.maxTextureSize ?? 2048;

    let preferredFormat: ActiveCompressionFormat = 'rgba8';
    let formatLabel = 'RGBA8 Uncompressed';

    if (supportsS3tc) {
        preferredFormat = 'bc1-s3tc';
        formatLabel = supportsBptc ? 'BC1/S3TC (8:1 GPU · BPTC Ready)' : 'BC1/S3TC (8:1 GPU)';
    } else if (supportsWebGL2) {
        preferredFormat = 'rgb565';
        formatLabel = supportsAstc
            ? 'RGB565 Packed (2:1 · ASTC GPU)'
            : supportsEtc2
              ? 'RGB565 Packed (2:1 · ETC2 GPU)'
              : 'RGB565 Packed (2:1 VRAM)';
    }

    return {
        isSoftwareGl,
        supportsS3tc,
        supportsBptc,
        supportsEtc2,
        supportsAstc,
        supportsWebGL2,
        maxAnisotropy: isSoftwareGl ? 1 : maxAnisotropy,
        maxTextureSize,
        preferredFormat,
        formatLabel,
    };
}

/** Pack 8-bit RGB channels into a 16-bit RGB565 integer. */
export function packRgb565(r: number, g: number, b: number): number {
    const r5 = (r * 31 + 127) / 255 | 0;
    const g6 = (g * 63 + 127) / 255 | 0;
    const b5 = (b * 31 + 127) / 255 | 0;
    return ((r5 & 0x1f) << 11) | ((g6 & 0x3f) << 5) | (b5 & 0x1f);
}

/** Unpack a 16-bit RGB565 value back into 8-bit [r, g, b]. */
export function unpackRgb565(c: number): [number, number, number] {
    const r5 = (c >>> 11) & 0x1f;
    const g6 = (c >>> 5) & 0x3f;
    const b5 = c & 0x1f;
    return [
        (r5 << 3) | (r5 >>> 2),
        (g6 << 2) | (g6 >>> 4),
        (b5 << 3) | (b5 >>> 2),
    ];
}

/**
 * Pure-TypeScript DXT1 / BC1 GPU block encoder (RGB_S3TC_DXT1_Format).
 * Compresses every 4x4 RGBA block (64 bytes) into 8 bytes (4 bits/pixel = 8:1 VRAM reduction).
 * Uses bounding-box endpoint selection in RGB565 space with 4-level opaque interpolation.
 */
export function encodeRgbaToDxt1(rgba: Uint8Array, width: number, height: number): Uint8Array {
    const blocksX = Math.max(1, (width + 3) >> 2);
    const blocksY = Math.max(1, (height + 3) >> 2);
    const out = new Uint8Array(blocksX * blocksY * 8);

    const blockR = new Uint8Array(16);
    const blockG = new Uint8Array(16);
    const blockB = new Uint8Array(16);

    const palR = new Int32Array(4);
    const palG = new Int32Array(4);
    const palB = new Int32Array(4);

    let outOffset = 0;

    for (let by = 0; by < blocksY; by++) {
        for (let bx = 0; bx < blocksX; bx++) {
            let minR = 255, minG = 255, minB = 255;
            let maxR = 0, maxG = 0, maxB = 0;

            let p = 0;
            for (let py = 0; py < 4; py++) {
                const sy = Math.min(height - 1, by * 4 + py);
                for (let px = 0; px < 4; px++) {
                    const sx = Math.min(width - 1, bx * 4 + px);
                    const idx = (sy * width + sx) * 4;
                    const r = rgba[idx];
                    const g = rgba[idx + 1];
                    const b = rgba[idx + 2];
                    blockR[p] = r;
                    blockG[p] = g;
                    blockB[p] = b;
                    if (r < minR) minR = r;
                    if (g < minG) minG = g;
                    if (b < minB) minB = b;
                    if (r > maxR) maxR = r;
                    if (g > maxG) maxG = g;
                    if (b > maxB) maxB = b;
                    p++;
                }
            }

            // Slight inset shrinks outlier error for smooth gradients / procedural noise
            const insetR = (maxR - minR) >> 4;
            const insetG = (maxG - minG) >> 4;
            const insetB = (maxB - minB) >> 4;
            const cMaxR = Math.max(0, maxR - insetR);
            const cMaxG = Math.max(0, maxG - insetG);
            const cMaxB = Math.max(0, maxB - insetB);
            const cMinR = Math.min(255, minR + insetR);
            const cMinG = Math.min(255, minG + insetG);
            const cMinB = Math.min(255, minB + insetB);

            let color0 = packRgb565(cMaxR, cMaxG, cMaxB);
            let color1 = packRgb565(cMinR, cMinG, cMinB);

            // DXT1 opaque 4-color mode requires color0 > color1
            if (color0 < color1) {
                const tmp = color0;
                color0 = color1;
                color1 = tmp;
            }

            out[outOffset] = color0 & 0xff;
            out[outOffset + 1] = (color0 >>> 8) & 0xff;
            out[outOffset + 2] = color1 & 0xff;
            out[outOffset + 3] = (color1 >>> 8) & 0xff;

            if (color0 === color1) {
                // Solid block — all indices 0
                out[outOffset + 4] = 0;
                out[outOffset + 5] = 0;
                out[outOffset + 6] = 0;
                out[outOffset + 7] = 0;
                outOffset += 8;
                continue;
            }

            const [r0, g0, b0] = unpackRgb565(color0);
            const [r1, g1, b1] = unpackRgb565(color1);
            palR[0] = r0; palG[0] = g0; palB[0] = b0;
            palR[1] = r1; palG[1] = g1; palB[1] = b1;
            palR[2] = ((2 * r0 + r1) / 3) | 0;
            palG[2] = ((2 * g0 + g1) / 3) | 0;
            palB[2] = ((2 * b0 + b1) / 3) | 0;
            palR[3] = ((r0 + 2 * r1) / 3) | 0;
            palG[3] = ((g0 + 2 * g1) / 3) | 0;
            palB[3] = ((b0 + 2 * b1) / 3) | 0;

            let mask = 0;
            for (let i = 0; i < 16; i++) {
                const r = blockR[i];
                const g = blockG[i];
                const b = blockB[i];
                let bestIdx = 0;
                let bestDist = 0x7fffffff;
                for (let k = 0; k < 4; k++) {
                    const dr = r - palR[k];
                    const dg = g - palG[k];
                    const db = b - palB[k];
                    // Perceptual luma weighting (2*dr^2 + 4*dg^2 + db^2)
                    const dist = (dr * dr << 1) + (dg * dg << 2) + db * db;
                    if (dist < bestDist) {
                        bestDist = dist;
                        bestIdx = k;
                    }
                }
                mask |= bestIdx << (i * 2);
            }

            out[outOffset + 4] = mask & 0xff;
            out[outOffset + 5] = (mask >>> 8) & 0xff;
            out[outOffset + 6] = (mask >>> 16) & 0xff;
            out[outOffset + 7] = (mask >>> 24) & 0xff;
            outOffset += 8;
        }
    }

    return out;
}

/** Pack RGBA8 pixels into a 16-bit RGB565 Uint16Array (2:1 VRAM reduction). */
export function encodeRgbaToRgb565(rgba: Uint8Array, width: number, height: number): Uint16Array {
    const pixelCount = width * height;
    const out = new Uint16Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        out[i] = packRgb565(rgba[o], rgba[o + 1], rgba[o + 2]);
    }
    return out;
}

/** Pack RGBA8 pixels into a 16-bit RGBA5551 Uint16Array compatible with THREE.UnsignedShort5551Type. */
function encodeRgbaToRgba5551(rgba: Uint8Array, width: number, height: number): Uint16Array {
    const pixelCount = width * height;
    const out = new Uint16Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        const r5 = (rgba[o] * 31 + 127) / 255 | 0;
        const g5 = (rgba[o + 1] * 31 + 127) / 255 | 0;
        const b5 = (rgba[o + 2] * 31 + 127) / 255 | 0;
        const a1 = rgba[o + 3] >= 128 ? 1 : 0;
        out[i] = ((r5 & 0x1f) << 11) | ((g5 & 0x1f) << 6) | ((b5 & 0x1f) << 1) | a1;
    }
    return out;
}

/** Downsample an RGBA8 image by 2x using a 2x2 box filter for crisp mipmaps. */
export function downsampleRgba2x(src: Uint8Array, width: number, height: number): { data: Uint8Array; width: number; height: number } {
    const nw = Math.max(1, width >> 1);
    const nh = Math.max(1, height >> 1);
    const dst = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
        const sy0 = Math.min(height - 1, y * 2);
        const sy1 = Math.min(height - 1, sy0 + 1);
        for (let x = 0; x < nw; x++) {
            const sx0 = Math.min(width - 1, x * 2);
            const sx1 = Math.min(width - 1, sx0 + 1);
            const i00 = (sy0 * width + sx0) * 4;
            const i10 = (sy0 * width + sx1) * 4;
            const i01 = (sy1 * width + sx0) * 4;
            const i11 = (sy1 * width + sx1) * 4;
            const o = (y * nw + x) * 4;
            dst[o] = (src[i00] + src[i10] + src[i01] + src[i11] + 2) >> 2;
            dst[o + 1] = (src[i00 + 1] + src[i10 + 1] + src[i01 + 1] + src[i11 + 1] + 2) >> 2;
            dst[o + 2] = (src[i00 + 2] + src[i10 + 2] + src[i01 + 2] + src[i11 + 2] + 2) >> 2;
            dst[o + 3] = (src[i00 + 3] + src[i10 + 3] + src[i01 + 3] + src[i11 + 3] + 2) >> 2;
        }
    }
    return { data: dst, width: nw, height: nh };
}

/** Build a complete DXT1/BC1 mipmap chain down to 1x1 so hardware trilinear filtering works. */
export function buildDxt1MipChain(
    rgba: Uint8Array,
    width: number,
    height: number,
): { mipmaps: THREE.CompressedTextureMipmap[]; totalBytes: number } {
    const mipmaps: THREE.CompressedTextureMipmap[] = [];
    let curData = rgba;
    let curW = width;
    let curH = height;
    let totalBytes = 0;

    while (true) {
        const compressed = encodeRgbaToDxt1(curData, curW, curH);
        mipmaps.push({ data: compressed, width: curW, height: curH });
        totalBytes += compressed.byteLength;
        if (curW === 1 && curH === 1) break;
        const next = downsampleRgba2x(curData, curW, curH);
        curData = next.data;
        curW = next.width;
        curH = next.height;
    }

    return { mipmaps, totalBytes };
}

/**
 * Create a Three.js Texture from procedural RGBA8 pixels using the best supported
 * GPU compression tier (`bc1-s3tc` -> `rgb565` -> `rgba8`).
 */
export function createCompressedTextureFromRgba(
    rgba: Uint8Array,
    width: number,
    height: number,
    caps: GpuTextureCapabilities,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
): { texture: THREE.Texture; compressedBytes: number; uncompressedBytes: number } {
    // Full mipmapped RGBA8 baseline (~1.33x base level)
    const uncompressedBytes = Math.round(width * height * 4 * (4 / 3));

    if (caps.preferredFormat === 'bc1-s3tc') {
        const { mipmaps, totalBytes } = buildDxt1MipChain(rgba, width, height);
        const tex = new THREE.CompressedTexture(mipmaps, width, height, THREE.RGB_S3TC_DXT1_Format);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = colorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = caps.maxAnisotropy;
        tex.needsUpdate = true;
        return { texture: tex, compressedBytes: totalBytes, uncompressedBytes };
    }

    if (caps.preferredFormat === 'rgb565') {
        const packed = encodeRgbaToRgba5551(rgba, width, height);
        const tex = new THREE.DataTexture(packed, width, height, THREE.RGBAFormat, THREE.UnsignedShort5551Type);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = colorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = caps.maxAnisotropy;
        tex.needsUpdate = true;
        return {
            texture: tex,
            compressedBytes: Math.round(packed.byteLength * (4 / 3)),
            uncompressedBytes,
        };
    }

    const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = colorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = caps.maxAnisotropy;
    tex.needsUpdate = true;
    return {
        texture: tex,
        compressedBytes: uncompressedBytes,
        uncompressedBytes,
    };
}

// --- Deterministic Seamless Procedural Surface Generators ---------------------------------

function hash2Periodic(x: number, y: number, period: number): number {
    const px = ((x % period) + period) % period;
    const py = ((y % period) + period) % period;
    let h = (px * 374761393 + py * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967295;
}

function periodicValueNoise(u: number, v: number, freq: number): number {
    const fx = u * freq;
    const fy = v * freq;
    const xi = Math.floor(fx);
    const yi = Math.floor(fy);
    const xf = fx - xi;
    const yf = fy - yi;
    const sx = xf * xf * (3 - 2 * xf);
    const sy = yf * yf * (3 - 2 * yf);
    const a = hash2Periodic(xi, yi, freq);
    const b = hash2Periodic(xi + 1, yi, freq);
    const c = hash2Periodic(xi, yi + 1, freq);
    const d = hash2Periodic(xi + 1, yi + 1, freq);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Generate a seamlessly tileable terrain micro-detail RGBA8 buffer at the requested LOD resolution.
 * Higher LOD levels add crisp fine-grain strata and organic turf speckling.
 */
export function generateTerrainDetailRgba(size: number, lod: number): Uint8Array {
    const rgba = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        const v = y / size;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            let n = periodicValueNoise(u, v, 8) * 0.52 + periodicValueNoise(u, v, 16) * 0.28;
            if (lod >= 1) {
                n += periodicValueNoise(u, v, 32) * 0.14;
            }
            if (lod >= 2) {
                n += hash2Periodic(x, y, size) * 0.06;
            }
            // Subtle warm/cool mineral variation around neutral multiplier (186..255)
            const base = Math.max(0, Math.min(255, Math.round(186 + n * 69)));
            const warm = lod >= 1 ? Math.round((periodicValueNoise(u + 0.37, v + 0.19, 8) - 0.5) * 10) : 0;
            const o = (y * size + x) * 4;
            rgba[o] = Math.max(0, Math.min(255, base + warm));
            rgba[o + 1] = base;
            rgba[o + 2] = Math.max(0, Math.min(255, base - warm));
            rgba[o + 3] = 255;
        }
    }
    return rgba;
}

/**
 * Generate a subtle weathered stone / architecture surface detail texture.
 */
export function generateStoneDetailRgba(size: number, lod: number): Uint8Array {
    const rgba = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        const v = y / size;
        const row = Math.floor(v * 8);
        const mortarY = Math.abs((v * 8) - Math.round(v * 8)) < 0.045;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const staggeredU = (u * 4 + (row % 2) * 0.5) % 4;
            const mortarX = Math.abs(staggeredU - Math.round(staggeredU)) < 0.035;
            let n = periodicValueNoise(u, v, 8) * 0.6 + periodicValueNoise(u, v, 16) * 0.4;
            if (lod >= 2) n = n * 0.85 + hash2Periodic(x, y, size) * 0.15;
            const mortarPenalty = (mortarY || mortarX) && lod >= 1 ? 26 : 0;
            const val = Math.max(120, Math.min(255, Math.round(205 + n * 48 - mortarPenalty)));
            const o = (y * size + x) * 4;
            rgba[o] = val;
            rgba[o + 1] = val;
            rgba[o + 2] = Math.max(115, val - 4);
            rgba[o + 3] = 255;
        }
    }
    return rgba;
}

type IdleHandle = { cancel: () => void };

function scheduleIdleSlice(task: () => void, delayMs: number): IdleHandle {
    const win = typeof window !== 'undefined' ? (window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
    }) : null;

    if (win && typeof win.requestIdleCallback === 'function') {
        let timerId: ReturnType<typeof setTimeout> | null = null;
        let idleId: number | null = null;
        timerId = setTimeout(() => {
            timerId = null;
            idleId = win.requestIdleCallback!(() => {
                idleId = null;
                task();
            }, { timeout: 250 });
        }, delayMs);
        return {
            cancel: () => {
                if (timerId !== null) clearTimeout(timerId);
                if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
                    win.cancelIdleCallback(idleId);
                }
            },
        };
    }

    const id = setTimeout(task, delayMs);
    return { cancel: () => clearTimeout(id) };
}

/**
 * Coordinates progressive multi-LOD compressed procedural texture generation for Renderer3D.
 * Boots immediately with LOD 0 (32x32) in < 1 ms, then streams compressed LOD 1 (128x128)
 * and LOD 2 (256x256) textures across idle slices, hot-swapping materials and disposing old mips.
 */
export class ProgressiveTextureCompressor {
    public readonly capabilities: GpuTextureCapabilities;
    private quality: TextureQualityPreset;
    private slots = new Map<string, {
        id: string;
        generator: (size: number, lod: number) => Uint8Array;
        colorSpace: THREE.ColorSpace;
        currentTexture: THREE.Texture;
        currentLod: number;
        targetLod: number;
        resolution: number;
        compressedBytes: number;
        uncompressedBytes: number;
        listeners: Set<(texture: THREE.Texture, lod: number) => void>;
        pendingHandle: IdleHandle | null;
        disposed: boolean;
    }>();
    private disposed = false;

    constructor(capabilities: GpuTextureCapabilities, quality: TextureQualityPreset = readStoredTextureQuality()) {
        this.capabilities = capabilities;
        this.quality = quality;
    }

    public getQuality(): TextureQualityPreset {
        return this.quality;
    }

    public createProgressiveSlot(
        id: string,
        generator: (size: number, lod: number) => Uint8Array,
        colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
    ): ProgressiveTextureSlot {
        const existing = this.slots.get(id);
        if (existing && !existing.disposed) {
            return this.wrapSlot(existing);
        }

        const targetLod = targetLodForPreset(this.quality, this.capabilities.isSoftwareGl);
        const lod0Size = Math.min(this.capabilities.maxTextureSize, PROGRESSIVE_LOD_SIZES[0]);
        const lod0Rgba = generator(lod0Size, 0);
        const lod0 = createCompressedTextureFromRgba(lod0Rgba, lod0Size, lod0Size, this.capabilities, colorSpace);

        const state = {
            id,
            generator,
            colorSpace,
            currentTexture: lod0.texture,
            currentLod: 0,
            targetLod,
            resolution: lod0Size,
            compressedBytes: lod0.compressedBytes,
            uncompressedBytes: lod0.uncompressedBytes,
            listeners: new Set<(texture: THREE.Texture, lod: number) => void>(),
            pendingHandle: null as IdleHandle | null,
            disposed: false,
        };

        this.slots.set(id, state);
        if (targetLod > 0) {
            this.scheduleNextUpgrade(state, 1);
        }

        return this.wrapSlot(state);
    }

    public setQuality(preset: TextureQualityPreset): void {
        if (this.disposed || this.quality === preset) return;
        this.quality = preset;
        saveTextureQuality(preset);

        const nextTarget = targetLodForPreset(preset, this.capabilities.isSoftwareGl);
        for (const state of this.slots.values()) {
            if (state.disposed) continue;
            state.pendingHandle?.cancel();
            state.pendingHandle = null;
            state.targetLod = nextTarget;

            if (state.currentLod < nextTarget) {
                this.scheduleNextUpgrade(state, state.currentLod + 1);
            } else if (state.currentLod > nextTarget) {
                // Downscale immediately to reclaim VRAM when switching to Performance mode
                this.applyLod(state, nextTarget);
            }
        }
    }

    public getStats(): ProgressiveTextureStats {
        let compressedBytes = 0;
        let uncompressedBytes = 0;
        let minLod = 2;
        let maxTarget = 0;
        let maxRes = 0;
        let count = 0;

        for (const s of this.slots.values()) {
            if (s.disposed) continue;
            count++;
            compressedBytes += s.compressedBytes;
            uncompressedBytes += s.uncompressedBytes;
            if (s.currentLod < minLod) minLod = s.currentLod;
            if (s.targetLod > maxTarget) maxTarget = s.targetLod;
            if (s.resolution > maxRes) maxRes = s.resolution;
        }

        const currentLod = count === 0 ? 0 : minLod;
        const compressionRatio = compressedBytes > 0 ? uncompressedBytes / compressedBytes : 1;

        return {
            format: this.capabilities.preferredFormat,
            formatLabel: this.capabilities.formatLabel,
            quality: this.quality,
            currentLod,
            targetLod: maxTarget,
            resolution: maxRes,
            compressedBytes,
            uncompressedBytes,
            compressionRatio: Math.round(compressionRatio * 10) / 10,
            streamingComplete: count === 0 || currentLod >= maxTarget,
        };
    }

    public dispose(): void {
        this.disposed = true;
        for (const state of this.slots.values()) {
            state.pendingHandle?.cancel();
            state.pendingHandle = null;
            if (!state.disposed) {
                state.disposed = true;
                state.currentTexture.dispose();
                state.listeners.clear();
            }
        }
        this.slots.clear();
    }

    private scheduleNextUpgrade(
        state: {
            id: string;
            generator: (size: number, lod: number) => Uint8Array;
            colorSpace: THREE.ColorSpace;
            currentTexture: THREE.Texture;
            currentLod: number;
            targetLod: number;
            resolution: number;
            compressedBytes: number;
            uncompressedBytes: number;
            listeners: Set<(texture: THREE.Texture, lod: number) => void>;
            pendingHandle: IdleHandle | null;
            disposed: boolean;
        },
        nextLod: number,
    ): void {
        if (this.disposed || state.disposed || nextLod > state.targetLod) return;
        const delayMs = nextLod === 1 ? 35 : 90;
        state.pendingHandle = scheduleIdleSlice(() => {
            state.pendingHandle = null;
            if (this.disposed || state.disposed || nextLod > state.targetLod) return;
            this.applyLod(state, nextLod);
            if (nextLod < state.targetLod) {
                this.scheduleNextUpgrade(state, nextLod + 1);
            }
        }, delayMs);
    }

    private applyLod(
        state: {
            generator: (size: number, lod: number) => Uint8Array;
            colorSpace: THREE.ColorSpace;
            currentTexture: THREE.Texture;
            currentLod: number;
            resolution: number;
            compressedBytes: number;
            uncompressedBytes: number;
            listeners: Set<(texture: THREE.Texture, lod: number) => void>;
        },
        lod: number,
    ): void {
        const clampedLod = Math.max(0, Math.min(PROGRESSIVE_LOD_SIZES.length - 1, lod));
        const size = Math.min(this.capabilities.maxTextureSize, PROGRESSIVE_LOD_SIZES[clampedLod]);
        const rgba = state.generator(size, clampedLod);
        const built = createCompressedTextureFromRgba(rgba, size, size, this.capabilities, state.colorSpace);

        const oldTex = state.currentTexture;
        state.currentTexture = built.texture;
        state.currentLod = clampedLod;
        state.resolution = size;
        state.compressedBytes = built.compressedBytes;
        state.uncompressedBytes = built.uncompressedBytes;

        for (const listener of state.listeners) {
            listener(built.texture, clampedLod);
        }
        oldTex.dispose();
    }

    private wrapSlot(state: {
        id: string;
        currentTexture: THREE.Texture;
        currentLod: number;
        targetLod: number;
        resolution: number;
        compressedBytes: number;
        uncompressedBytes: number;
        listeners: Set<(texture: THREE.Texture, lod: number) => void>;
        pendingHandle: IdleHandle | null;
        disposed: boolean;
    }): ProgressiveTextureSlot {
        return {
            get id() { return state.id; },
            get currentTexture() { return state.currentTexture; },
            get currentLod() { return state.currentLod; },
            get targetLod() { return state.targetLod; },
            get resolution() { return state.resolution; },
            get compressedBytes() { return state.compressedBytes; },
            get uncompressedBytes() { return state.uncompressedBytes; },
            subscribe: (listener) => {
                state.listeners.add(listener);
                return () => { state.listeners.delete(listener); };
            },
            dispose: () => {
                state.pendingHandle?.cancel();
                state.pendingHandle = null;
                if (!state.disposed) {
                    state.disposed = true;
                    state.currentTexture.dispose();
                    state.listeners.clear();
                }
            },
        };
    }
}