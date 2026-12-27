import { NJD_FLAG, type Triangle } from '../../../dreamcast/ninja.js';
import type { Affine } from '../../../map/drawing.js';
import { PER_CORNER, type Surface } from './faces.js';
import { either, filledFrom, heightsOf, rows, spread, type Box, type Heights } from './raster.js';
import { LIGHT_STEPS } from './light.js';
import type { TextureSource } from './textures.js';

/*
 * One floor of an act (or a whole act without floors) from straight above, in its outline's frame to the pixel, no
 * line painted. The ground's height at each pixel first, then the game's faces, those within HEAD over it. Written for the sandbox, an interpreter: nothing is
 * made per pixel, and every pass walks only the pixels that hold something (raster.ts).
 */
/** How far over the ground is still drawn, in world units (Sonic is about 10 tall): a kerb, a low rock, not a roof. */
export const HEAD = 14;
const SINK = 8;
/** What is drawn past the ground's edge: world units, and never more than this share of the picture's width, or a small map's edge is mostly margin. */
export const REACH = 10;
const REACH_SHARE = 0.003;
const reachOf = (a: Affine, k: number, w: number): number => Math.max(1, Math.round(Math.min(REACH * a.scale * k, w * REACH_SHARE)));
const SCENERY = 0.4;
const BELOW = 0.45;
/* the lowest ground of an act without floors, against its highest, by rank */
const LOWEST = 0.62;
const FALL = 20;
const SHADOW = 30;
const SHADE = 0.45;
/* ground the game's land draws nothing on: what an object places */
const PLAIN = [134, 134, 134] as const;
/* water nothing is drawn on, and water with no ground under it: its texture there is whole bright squares */
const SEA = [38, 98, 158] as const;
const CALM = 0.8;
const TILE = 16;
const LAST = LIGHT_STEPS - 1;

export interface Floor {
    /** its ground and what's below it */
    readonly ground: readonly Triangle[];
    /** roofs over it, painted only where this floor has no ground */
    readonly roofs: readonly Triangle[];
    readonly water: readonly Triangle[];
    /** ground lower than this is another floor's */
    readonly from: number;
    /** an act without floors: its lower ground is a little darker, by height */
    readonly whole: boolean;
}
export interface Picture {
    readonly width: number;
    readonly height: number;
    readonly pixels: Uint8Array;
    /** pixels: `sea` is water with no ground under it, `past` what's painted beside both */
    readonly stats: { ground: number; painted: number; past: number; sea: number; mean: number };
}

const wrap = (at: number, side: number, clamp: boolean, flip: boolean): number => {
    if (clamp) return at < 0 ? 0 : at >= side ? side - 1 : at;
    if (!flip) return at & (side - 1);
    const m = at & (2 * side - 1);
    return m < side ? m : 2 * side - 1 - m;
};

/** What the painter works on: the frame in pixels, the box round all that can be painted, and what's painted so far. */
interface Work {
    readonly box: Box;
    readonly X: (x: number) => number;
    readonly Y: (z: number) => number;
    /** the canvas's own tiles, TILE pixels a side: the lowest and highest that may be painted in each */
    readonly across: number;
    readonly down: number;
    readonly lowest: Float32Array;
    readonly highest: Float32Array;
    /** the same at each pixel of the box: from a little under the ground to HEAD over it, or to the water over that */
    readonly low: Float32Array;
    readonly high: Float32Array;
    readonly depth: Float32Array;
    /** RGBA */
    readonly pixels: Uint8Array;
}

/** The box round some triangles, `by` pixels past them and inside the picture. */
function boxOf(tris: ReadonlyArray<readonly Triangle[]>, X: Work['X'], Y: Work['Y'], w: number, h: number, by: number): Box {
    let [x0, y0, x1, y1] = [w, h, 0, 0];
    for (const list of tris)
        for (const t of list)
            for (const p of t) {
                const [x, y] = [X(p.x), Y(p.z)];
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
            }
    const [left, top] = [Math.max(0, Math.floor(x0) - by), Math.max(0, Math.floor(y0) - by)];
    return { x0: left, y0: top, w: Math.max(1, Math.min(w, Math.ceil(x1) + by) - left), h: Math.max(1, Math.min(h, Math.ceil(y1) + by) - top) };
}

function maskOf(live: Int32Array, near: Float32Array, sea: Float32Array, work: Work): void {
    const { box, across, lowest, highest, low, high } = work;
    let row = -1;
    let line = 0;
    let end = 0;
    for (let k = 0; k < live.length; k++) {
        const i = live[k] ?? 0;
        if (i >= end) {
            row = Math.floor(i / box.w);
            end = (row + 1) * box.w;
            line = Math.floor((row + box.y0) / TILE) * across;
        }
        const y = near[i] ?? 0;
        const s = sea[i] ?? NaN;
        const dry = y !== y;
        const lo = (dry ? s : y) - SINK;
        let hi = dry ? s + 1 : y + HEAD;
        if (s > y && s + 1 > hi) hi = s + 1;
        low[i] = lo;
        high[i] = hi;
        const t = line + Math.floor((i - row * box.w + box.x0) / TILE);
        if (lo < (lowest[t] ?? 0)) lowest[t] = lo;
        if (hi > (highest[t] ?? 0)) highest[t] = hi;
    }
}

/** Whether any tile a triangle's box lies on may be painted at its heights. */
function wanted({ across, down, lowest, highest }: Work, c: Float32Array, t: number, px: Float32Array): boolean {
    const lo = Math.min(c[t + 1] ?? 0, c[t + 7] ?? 0, c[t + 13] ?? 0);
    const hi = Math.max(c[t + 1] ?? 0, c[t + 7] ?? 0, c[t + 13] ?? 0);
    const fy = Math.max(0, Math.floor(Math.min(px[1] ?? 0, px[3] ?? 0, px[5] ?? 0) / TILE));
    const ty = Math.min(down - 1, Math.floor(Math.max(px[1] ?? 0, px[3] ?? 0, px[5] ?? 0) / TILE));
    const fx = Math.max(0, Math.floor(Math.min(px[0] ?? 0, px[2] ?? 0, px[4] ?? 0) / TILE));
    const tx = Math.min(across - 1, Math.floor(Math.max(px[0] ?? 0, px[2] ?? 0, px[4] ?? 0) / TILE));
    for (let y = fy; y <= ty; y++) for (let x = fx; x <= tx; x++) if (lo <= (highest[y * across + x] ?? 0) && hi >= (lowest[y * across + x] ?? 0)) return true;
    return false;
}

function place({ X, Y }: Work, c: Float32Array, t: number, px: Float32Array): void {
    for (let q = 0; q < 3; q++) {
        px[2 * q] = X(c[t + q * PER_CORNER] ?? 0);
        px[2 * q + 1] = Y(c[t + q * PER_CORNER + 2] ?? 0);
    }
}

function paintSurface(work: Work, { corners: c, texture, flags, alpha, colours }: Surface, textures: TextureSource): void {
    const { box, low, high, depth, pixels } = work;
    const px = new Float32Array(6);
    const kept: number[] = [];
    let texels = 0;
    let page = 0;
    const textured = (flags & NJD_FLAG.texture) !== 0 && !(flags & NJD_FLAG.env);
    for (let t = 0; t < c.length; t += 3 * PER_CORNER) {
        place(work, c, t, px);
        if (!wanted(work, c, t, px)) continue;
        kept.push(t);
        const [u, v] = [c[t + 4] ?? 0, c[t + 5] ?? 0];
        texels += Math.abs(((c[t + 10] ?? 0) - u) * ((c[t + 17] ?? 0) - v) - ((c[t + 16] ?? 0) - u) * ((c[t + 11] ?? 0) - v));
        page += Math.abs(((px[2] ?? 0) - (px[0] ?? 0)) * ((px[5] ?? 0) - (px[1] ?? 0)) - ((px[4] ?? 0) - (px[0] ?? 0)) * ((px[3] ?? 0) - (px[1] ?? 0)));
    }
    if (!kept.length) return;
    const full = textured ? textures.side(texture) : 0;
    /* the size where a texel is about a pixel */
    const image = textured ? textures.at(texture, Math.max(0, Math.round(Math.log2(Math.max(1e-6, (texels * full * full) / Math.max(1e-6, page))) / 2))) : undefined;
    /* a plain black says nothing: the ground there is drawn bare, so the way still reads */
    if (image?.black) return;
    const blended = (flags & NJD_FLAG.alpha) !== 0;
    const over = blended ? 0.05 : 0;
    const side = image?.side ?? 1;
    const source = image?.pixels;
    const [cu, cv, fu, fv] = [(flags & NJD_FLAG.clampU) !== 0, (flags & NJD_FLAG.clampV) !== 0, (flags & NJD_FLAG.flipU) !== 0, (flags & NJD_FLAG.flipV) !== 0];
    /* a texture that only repeats, the usual, is found by its low bits */
    const [repeats, bits] = [!cu && !cv && !fu && !fv, side - 1];
    const plain = !(flags & NJD_FLAG.ignoreLight);
    for (const t of kept) {
        place(work, c, t, px);
        const y0 = c[t + 1] ?? 0;
        const [y1, y2] = [(c[t + 7] ?? 0) - y0, (c[t + 13] ?? 0) - y0];
        const n0 = c[t + 3] ?? 0;
        const [n1, n2] = [(c[t + 9] ?? 0) - n0, (c[t + 15] ?? 0) - n0];
        const u0 = c[t + 4] ?? 0;
        const [u1, u2] = [(c[t + 10] ?? 0) - u0, (c[t + 16] ?? 0) - u0];
        const v0 = c[t + 5] ?? 0;
        const [v1, v2] = [(c[t + 11] ?? 0) - v0, (c[t + 17] ?? 0) - v0];
        rows(box, px[0] ?? 0, px[1] ?? 0, px[2] ?? 0, px[3] ?? 0, px[4] ?? 0, px[5] ?? 0, (row, from, to, w1, w2, d1, d2) => {
            const end = row + to;
            for (let i = row + from; i <= end; i++, w1 += d1, w2 += d2) {
                const y = y0 + y1 * w1 + y2 * w2;
                const was = depth[i] ?? 0;
                if (y <= was - over || y < (low[i] ?? 0) || y > (high[i] ?? 0)) continue;
                let red = 255;
                let green = 255;
                let blue = 255;
                let solid = 255;
                if (source) {
                    const v = Math.floor((v0 + v1 * w1 + v2 * w2) * side);
                    const u = Math.floor((u0 + u1 * w1 + u2 * w2) * side);
                    const e = (repeats ? (v & bits) * side + (u & bits) : wrap(v, side, cv, fv) * side + wrap(u, side, cu, fu)) * 4;
                    solid = source[e + 3] ?? 0;
                    red = source[e] ?? 0;
                    green = source[e + 1] ?? 0;
                    blue = source[e + 2] ?? 0;
                }
                const o = i * 4;
                let by = 1;
                if (blended) {
                    const share = (solid * alpha) / 65025;
                    if (share < 0.03) continue;
                    if (pixels[o + 3]) by = share;
                }
                if (plain) {
                    const l = Math.max(0, Math.min(LAST, Math.floor(n0 + n1 * w1 + n2 * w2))) * 6;
                    red = (red * (colours[l] ?? 0)) / 255;
                    green = (green * (colours[l + 1] ?? 0)) / 255;
                    blue = (blue * (colours[l + 2] ?? 0)) / 255;
                    if (source) {
                        red = Math.min(255, red + (colours[l + 3] ?? 0));
                        green = Math.min(255, green + (colours[l + 4] ?? 0));
                        blue = Math.min(255, blue + (colours[l + 5] ?? 0));
                    }
                }
                if (by === 1) {
                    pixels[o] = red;
                    pixels[o + 1] = green;
                    pixels[o + 2] = blue;
                } else {
                    pixels[o] = (pixels[o] ?? 0) * (1 - by) + red * by;
                    pixels[o + 1] = (pixels[o + 1] ?? 0) * (1 - by) + green * by;
                    pixels[o + 2] = (pixels[o + 2] ?? 0) * (1 - by) + blue * by;
                }
                pixels[o + 3] = 255;
                if (y > was) depth[i] = y;
            }
        });
    }
}

const beside = (i: number, w: number): number[] => [i % w ? i - 1 : -1, (i + 1) % w ? i + 1 : -1, i - w, i + w];

/** Ground the faces miss by a pixel at their edges takes the colour beside it, never the plain slate: that read as a row of dots. */
function closeSeams(on: Int32Array, w: number, pixels: Uint8Array): void {
    const seams: number[] = [];
    for (let k = 0; k < on.length; k++) {
        const i = on[k] ?? 0;
        if (pixels[i * 4 + 3]) continue;
        /* most bare ground has bare ground all round it */
        if (!pixels[i * 4 - 1] && !pixels[i * 4 + 7] && !pixels[(i - w) * 4 + 3] && !pixels[(i + w) * 4 + 3]) continue;
        const from = beside(i, w).find(j => pixels[j * 4 + 3]);
        if (from !== undefined) seams.push(i, from);
    }
    for (let k = 0; k < seams.length; k += 2) pixels.copyWithin((seams[k] ?? 0) * 4, (seams[k + 1] ?? 0) * 4, (seams[k + 1] ?? 0) * 4 + 4);
}

/** The faces painted over the ground and water; a function of its own, so what it works with is free before the finish. */
function paintFaces(frame: Pick<Work, 'box' | 'X' | 'Y' | 'across' | 'down'>, live: Int32Array, near: Float32Array, sea: Float32Array, surfaces: readonly Surface[], textures: TextureSource): Uint8Array {
    const [size, tiles] = [frame.box.w * frame.box.h, frame.across * frame.down];
    const work: Work = {
        ...frame,
        lowest: new Float32Array(tiles).fill(Infinity),
        highest: new Float32Array(tiles).fill(-Infinity),
        low: new Float32Array(size).fill(Infinity),
        high: new Float32Array(size).fill(-Infinity),
        depth: new Float32Array(size).fill(-Infinity),
        pixels: new Uint8Array(size * 4),
    };
    maskOf(live, near, sea, work);
    const clear = (s: Surface): number => (s.flags & NJD_FLAG.alpha ? 1 : 0);
    for (const s of [...surfaces].sort((p, q) => clear(p) - clear(q) || (p.corners[1] ?? 0) - (q.corners[1] ?? 0))) paintSurface(work, s, textures);
    return work.pixels;
}

/** One floor's picture, `w` by `h`: its frame's drawing at `k` pixels a unit. */
export function paintFloor(a: Affine, k: number, w: number, h: number, floor: Floor, surfaces: readonly Surface[], textures: TextureSource): Picture {
    const X = (x: number): number => (a.scale * x + a.tx) * k;
    const Y = (z: number): number => (a.scale * z + a.ty) * k;
    const reach = reachOf(a, k, w);
    const box = boxOf([floor.ground, floor.roofs, floor.water], X, Y, w, h, reach + 2);
    const ground = filledFrom(heightsOf(floor.ground, X, Y, box), heightsOf(floor.roofs, X, Y, box), floor.from);
    const sea = heightsOf(floor.water, X, Y, box);
    const near = spread(ground, box.w, reach);
    const live = either(near, sea);
    /* the margin is for the ground's edge over nothing: water there is water, right up to the shore */
    for (let k = 0; k < sea.on.length; k++) {
        const i = sea.on[k] ?? 0;
        if (Number.isNaN(ground.at[i])) near.at[i] = NaN;
    }
    const painted = paintFaces({ box, X, Y, across: Math.ceil(w / TILE), down: Math.ceil(h / TILE) }, live, near.at, sea.at, surfaces, textures);
    closeSeams(ground.on, box.w, painted);
    const stats = finish({ from: floor.from, whole: floor.whole, box, across: w, shade: Math.max(1, Math.round(SHADOW * a.scale * k)) }, ground, near.at, sea.at, live, painted);
    const pixels = new Uint8Array(w * h * 4);
    for (let y = 0; y < box.h; y++) pixels.set(painted.subarray(y * box.w * 4, (y + 1) * box.w * 4), ((y + box.y0) * w + box.x0) * 4);
    return { width: w, height: h, pixels, stats };
}

/* how light a floor's own ground is on the whole once it's raised, and the most a curve bends for that */
const WANTED = 112;
const BEND = 0.45;
/* black stays black (an unlit doorway, a gap): below the first nothing is raised, from the second all of it is */
const BLACK = 3;
const DARK = 18;
/* where a bright pixel is held back so pins still read on it */
const KNEE = 150;
const OVER = 0.4;

/** What each level of a floor is multiplied by, one curve for the whole of it: a dark one is raised, a light one left alone. */
function raised(mean: number): Float32Array {
    const bend = mean < WANTED ? Math.max(BEND, Math.log(WANTED / 255) / Math.log(Math.max(1, mean) / 255)) : 1;
    return Float32Array.from({ length: 256 }, (_, level) => {
        if (level <= BLACK) return 1;
        const by = (255 * (level / 255) ** bend) / level;
        return 1 + (by - 1) * Math.min(1, (level - BLACK) / (DARK - BLACK));
    });
}

/* how far a channel may lean to the floor's own colour, and the mean under which that colour is nothing to go by */
const TINT = 0.5;
const UNLIT = 12;
/** Bare ground's colour: a plain one, half way to the floor's own, so it reads as a platform and not as another place's ground. */
function plainOf(sums: readonly number[], mean: number): [number, number, number] {
    const own = (k: 0 | 1 | 2): number => PLAIN[k] * Math.max(1 - TINT, Math.min(1 + TINT, mean > UNLIT ? (sums[k] ?? 0) / mean : 1));
    return [(PLAIN[0] + own(0)) / 2, (PLAIN[1] + own(1)) / 2, (PLAIN[2] + own(2)) / 2];
}

const STEPS = 256;
/** Each height's share of the ground below it, in steps from the lowest to the highest. */
function ranksOf({ at, on }: Heights, box: Box, across: number): { min: number; max: number; table: Float32Array } {
    const some = new Float32Array(on.length);
    let count = 0;
    /* a sample: the picture's every seventh pixel */
    let end = 0;
    let shift = 0;
    for (let k = 0; k < on.length; k++) {
        const i = on[k] ?? 0;
        if (i >= end) {
            const row = Math.floor(i / box.w);
            end = (row + 1) * box.w;
            shift = (row + box.y0) * across + box.x0 - row * box.w;
        }
        if ((i + shift) % 7 === 0) some[count++] = at[i] ?? 0;
    }
    const sorted = some.subarray(0, count).sort();
    const [min, max] = [sorted[0] ?? 0, sorted[count - 1] ?? 0];
    const table = new Float32Array(STEPS + 1);
    for (let s = 0, n = 0; s <= STEPS; s++) {
        while (n < count && (sorted[n] ?? 0) <= min + ((max - min) * s) / STEPS) n++;
        table[s] = n / Math.max(1, count);
    }
    return { min, max, table };
}

function finish({ from, whole, box, across, shade }: { from: number; whole: boolean; box: Box; across: number; shade: number }, ground: Heights, near: Float32Array, sea: Float32Array, live: Int32Array, pixels: Uint8Array): Picture['stats'] {
    const stats = { ground: ground.on.length, painted: 0, past: 0, sea: 0, mean: 0 };
    const heights = ground.at;
    /* the floor's own ground: what's below it is another floor's, and shown darker */
    let own = 0;
    const sums: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < live.length; k++) {
        const i = live[k] ?? 0;
        const o = i * 4;
        if (!pixels[o + 3]) continue;
        const y = heights[i] ?? 0;
        if (y === y) {
            stats.painted++;
            if (y < from) continue;
            own++;
            sums[0] += pixels[o] ?? 0;
            sums[1] += pixels[o + 1] ?? 0;
            sums[2] += pixels[o + 2] ?? 0;
        } else {
            const s = sea[i] ?? NaN;
            if (s === s) stats.sea++;
            else stats.past++;
        }
    }
    for (const c of [0, 1, 2] as const) sums[c] /= Math.max(1, own);
    stats.mean = sums[0] * 0.3 + sums[1] * 0.59 + sums[2] * 0.11;
    const curve = raised(stats.mean);
    const plain = plainOf(sums, stats.mean);
    const shadow = shadowsOf(ground, box.w, shade);
    const ranked = whole ? ranksOf(ground, box, across) : undefined;
    const { min, max, table } = ranked ?? { min: 0, max: 0, table: undefined };
    const steps = max > min ? table : undefined;
    const span = max - min;
    for (let k = 0; k < live.length; k++) {
        const i = live[k] ?? 0;
        const o = i * 4;
        const y = near[i] ?? 0;
        const s = sea[i] ?? NaN;
        const g = heights[i] ?? 0;
        const on = g === g;
        const wet = s === s && !(y >= s);
        let r = pixels[o] ?? 0;
        let gr = pixels[o + 1] ?? 0;
        let b = pixels[o + 2] ?? 0;
        if (pixels[o + 3]) {
            /* no further than its strongest channel can go: a deep red on a dark floor keeps its hue */
            const lift = Math.min(curve[Math.floor(r * 0.3 + gr * 0.59 + b * 0.11)] ?? 1, 255 / Math.max(1, r, gr, b));
            r *= lift;
            gr *= lift;
            b *= lift;
            if (wet && !on) {
                r += (SEA[0] - r) * CALM;
                gr += (SEA[1] - gr) * CALM;
                b += (SEA[2] - b) * CALM;
            }
        } else {
            if (!on && !wet) continue;
            const c = wet ? SEA : plain;
            r = c[0];
            gr = c[1];
            b = c[2];
            pixels[o + 3] = 255;
        }
        let by = wet && s < from ? BELOW : 1;
        if (!wet) {
            if (y < from) by = BELOW;
            else if (steps) {
                const step = Math.round(((y - min) / span) * STEPS);
                by = LOWEST + (1 - LOWEST) * (steps[step < 0 ? 0 : step > STEPS ? STEPS : step] ?? 1);
            }
            by *= shadow[i] ?? 1;
            if (!on) by *= SCENERY;
        }
        const light = r > gr ? (r > b ? r : b) : gr > b ? gr : b;
        if (light > KNEE) by *= (KNEE + (light - KNEE) * OVER) / light;
        pixels[o] = r * by;
        pixels[o + 1] = gr * by;
        pixels[o + 2] = b * by;
    }
    return stats;
}

/** A shadow at the foot of every fall. */
function shadowsOf({ at, on }: Heights, w: number, steps: number): Float32Array {
    const shadow = new Float32Array(at.length).fill(1);
    let edge = new Int32Array(on.length);
    let n = 0;
    for (let k = 0; k < on.length; k++) {
        const i = on[k] ?? 0;
        const y = (at[i] ?? 0) + FALL;
        if ((at[i - 1] ?? NaN) >= y || (at[i + 1] ?? NaN) >= y || (at[i - w] ?? NaN) >= y || (at[i + w] ?? NaN) >= y) edge[n++] = i;
    }
    for (let k = 0; k < n; k++) shadow[edge[k] ?? 0] = 1 - SHADE;
    for (let s = 1; s < steps && n; s++) {
        const next = new Int32Array(n * 4);
        const dark = 1 - SHADE * (1 - s / steps);
        let m = 0;
        for (let k = 0; k < n; k++) {
            const i = edge[k] ?? 0;
            const y = at[i] ?? 0;
            for (let side = 0; side < 4; side++) {
                const j = side === 0 ? i - 1 : side === 1 ? i + 1 : side === 2 ? i - w : i + w;
                if (shadow[j] !== 1) continue;
                const d = (at[j] ?? NaN) - y;
                if (!(d < FALL && d > -FALL)) continue;
                shadow[j] = dark;
                next[m++] = j;
            }
        }
        edge = next;
        n = m;
    }
    return shadow;
}
