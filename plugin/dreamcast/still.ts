import { NJD_FLAG, type DrawnCorner, type Face, type Vec3 } from './ninja.js';
import type { RgbaImage } from './pvr.js';

/*
 * A model as a small picture: its faces (ninja.ts) seen from in front, a little above and to one
 * side, with no perspective, framed whole on a transparent square. Each is drawn as the game draws
 * it: its texture by its uvs, or by its normal where the texture is a reflection, over its
 * material's colour, its back left out unless the material shows both. A fixed light from over the
 * viewer's left shoulder stands in for a stage's.
 */

export interface StillView {
    /** degrees the model turns to its left before it's drawn: 0 looks along its -z */
    readonly yaw: number;
    /** degrees the viewer looks down on it */
    readonly pitch: number;
    /** degrees the picture turns, clockwise */
    readonly roll?: number;
}

/** A picture's side, and the clear edge left round the model, in pixels. */
export interface StillSize {
    readonly side: number;
    readonly margin: number;
}

/* drawn this many times over and averaged down, so its edges are smooth */
const SAMPLES = 4;
/* where in its square a sample is taken: just off the middle, each way by its own amount, so none
 * falls on the edge two see-through faces share and is drawn by both */
const SAMPLE_X = 0.5003;
const SAMPLE_Y = 0.4998;
/* towards the light, in the view: x right, y up, z to the viewer */
const LIGHT: Vec3 = { x: -0.4, y: 0.65, z: 0.65 };
const AMBIENT = 0.55;
const DIRECT = 0.6;
/* a texel or face fainter than this isn't there: it hides nothing behind it */
const SEEN_ALPHA = 1 / 255;

const RAD = Math.PI / 180;
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function unit(a: Vec3): Vec3 {
    const n = Math.sqrt(dot(a, a));
    return n > 0 ? { x: a.x / n, y: a.y / n, z: a.z / n } : a;
}

/** The view's turn of a point or a direction: x right, y up, z towards the viewer. */
function turnTo(view: StillView): (p: Vec3) => Vec3 {
    const [cy, sy, cp, sp] = [Math.cos(view.yaw * RAD), Math.sin(view.yaw * RAD), Math.cos(view.pitch * RAD), Math.sin(view.pitch * RAD)];
    const [cr, sr] = [Math.cos((view.roll ?? 0) * RAD), Math.sin((view.roll ?? 0) * RAD)];
    return p => {
        const x = p.x * cy + p.z * sy;
        const back = -p.x * sy + p.z * cy;
        const y = p.y * cp - back * sp;
        return { x: x * cr + y * sr, y: -x * sr + y * cr, z: p.y * sp + back * cp };
    };
}

interface ViewCorner extends DrawnCorner {
    /** where it lands, in samples, y down */
    readonly px: number;
    readonly py: number;
    readonly light: number;
}

interface ViewFace {
    readonly corners: readonly [ViewCorner, ViewCorner, ViewCorner];
    readonly face: Face;
    readonly depth: number;
}

/** Where a turned point lands, in samples: the points framed whole, centred, y down. */
function framer(points: readonly Vec3[], samples: number, margin: number): (p: Vec3) => { px: number; py: number } {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of points) {
        [x0, x1] = [Math.min(x0, p.x), Math.max(x1, p.x)];
        [y0, y1] = [Math.min(y0, p.y), Math.max(y1, p.y)];
    }
    const scale = (samples - 2 * margin) / Math.max(x1 - x0, y1 - y0);
    return p => ({ px: samples / 2 + (p.x - (x0 + x1) / 2) * scale, py: samples / 2 - (p.y - (y0 + y1) / 2) * scale });
}

/** One turned face as drawn, or none for one that shows the viewer only its back. */
function placeFace(face: Face, land: (p: Vec3) => { px: number; py: number }): ViewFace | undefined {
    const [a, b, c] = face.corners;
    const { flags } = face.material;
    const front = unit(cross(minus(b.pos, a.pos), minus(c.pos, a.pos)));
    if (front.z <= 0 && !(flags & NJD_FLAG.doubleSide)) return undefined;
    const place = (corner: DrawnCorner): ViewCorner => {
        const n = corner.normal ? unit(corner.normal) : front;
        /* a two-sided face seen from behind is lit as its back */
        const facing = front.z < 0 ? { x: -n.x, y: -n.y, z: -n.z } : n;
        const light = flags & NJD_FLAG.ignoreLight ? 1 : AMBIENT + DIRECT * Math.max(0, dot(facing, unit(LIGHT)));
        /* a reflection's place in its texture is the normal's, over the whole of it */
        const uv = flags & NJD_FLAG.env ? { u: n.x / 2 + 0.5, v: 0.5 - n.y / 2 } : {};
        return { ...corner, ...uv, ...land(corner.pos), light };
    };
    return { face, corners: [place(a), place(b), place(c)], depth: (a.pos.z + b.pos.z + c.pos.z) / 3 };
}

/** The faces as the view has them: turned, placed whole within the square, and lit. */
function placeFaces(faces: readonly Face[], view: StillView, samples: number, margin: number): ViewFace[] {
    const turn = turnTo(view);
    const turnCorner = (c: DrawnCorner): DrawnCorner => ({ ...c, pos: turn(c.pos), normal: c.normal && turn(c.normal) });
    const turned = faces.map(({ material, corners: [a, b, c] }): Face => ({ material, corners: [turnCorner(a), turnCorner(b), turnCorner(c)] }));
    const land = framer(turned.flatMap(f => f.corners.map(c => c.pos)), samples, margin);
    return turned.map(f => placeFace(f, land)).filter(f => f !== undefined);
}

/** A texel's column or row for a uv: clamped at the edge, mirrored or repeated as the material says. */
export function texelIndex(uv: number, size: number, clamp: boolean, flip: boolean): number {
    const at = Math.floor(uv * size);
    if (clamp) return Math.max(0, Math.min(size - 1, at));
    const mod = (n: number, m: number) => ((n % m) + m) % m;
    if (!flip) return mod(at, size);
    const m = mod(at, size * 2);
    return m < size ? m : size * 2 - 1 - m;
}

/** The faces' colours in a square of samples: RGBA, straight alpha, 0 to 1 each. */
class Raster {
    readonly rgba: Float32Array;
    private readonly depth: Float32Array;

    constructor(readonly side: number) {
        this.rgba = new Float32Array(side * side * 4);
        this.depth = new Float32Array(side * side).fill(-Infinity);
    }

    draw({ corners: [a, b, c], face }: ViewFace, texture: RgbaImage | undefined, seeThrough: boolean): void {
        const area = (b.px - a.px) * (c.py - a.py) - (c.px - a.px) * (b.py - a.py);
        if (area === 0) return;
        const [left, right] = [Math.max(0, Math.floor(Math.min(a.px, b.px, c.px))), Math.min(this.side - 1, Math.ceil(Math.max(a.px, b.px, c.px)))];
        const [top, bottom] = [Math.max(0, Math.floor(Math.min(a.py, b.py, c.py))), Math.min(this.side - 1, Math.ceil(Math.max(a.py, b.py, c.py)))];
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
                const [sx, sy] = [x + SAMPLE_X, y + SAMPLE_Y];
                const wb = ((sx - a.px) * (c.py - a.py) - (c.px - a.px) * (sy - a.py)) / area;
                const wc = ((b.px - a.px) * (sy - a.py) - (sx - a.px) * (b.py - a.py)) / area;
                const wa = 1 - wb - wc;
                if (wa < 0 || wb < 0 || wc < 0) continue;
                const mix = (of: (v: ViewCorner) => number) => of(a) * wa + of(b) * wb + of(c) * wc;
                const at = y * this.side + x;
                const z = mix(v => v.pos.z);
                if (z <= (this.depth[at] ?? -Infinity)) continue;
                const rgba = colourAt(face, texture, mix(v => v.u), mix(v => v.v), mix(v => v.light));
                if (rgba[3] < SEEN_ALPHA) continue;
                if (!seeThrough) this.depth[at] = z;
                this.blend(at * 4, rgba, seeThrough);
            }
        }
    }

    private blend(at: number, [r, g, b, a]: Rgba, seeThrough: boolean): void {
        if (!seeThrough) {
            this.rgba.set([r, g, b, 1], at);
            return;
        }
        const under = this.rgba[at + 3] ?? 0;
        const alpha = a + under * (1 - a);
        const over = (top: number, k: number) => (top * a + (this.rgba[at + k] ?? 0) * under * (1 - a)) / alpha;
        this.rgba.set([over(r, 0), over(g, 1), over(b, 2), alpha], at);
    }
}

type Rgba = readonly [number, number, number, number];

function colourAt({ material }: Face, texture: RgbaImage | undefined, u: number, v: number, light: number): Rgba {
    const { flags, rgba } = material;
    let texel: Rgba = [1, 1, 1, 1];
    if (texture) {
        const x = texelIndex(u, texture.width, (flags & NJD_FLAG.clampU) !== 0, (flags & NJD_FLAG.flipU) !== 0);
        const y = texelIndex(v, texture.height, (flags & NJD_FLAG.clampV) !== 0, (flags & NJD_FLAG.flipV) !== 0);
        const at = (y * texture.width + x) * 4;
        const part = (k: number) => (texture.pixels[at + k] ?? 0) / 255;
        texel = [part(0), part(1), part(2), part(3)];
    }
    const lit = (k: 0 | 1 | 2) => Math.min(1, texel[k] * (rgba[k] / 255) * light);
    return [lit(0), lit(1), lit(2), texel[3] * (rgba[3] / 255)];
}

/** The samples averaged to the picture's pixels, each weighed by its alpha. */
function average(raster: Raster, side: number): RgbaImage {
    const pixels = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
            const sum = [0, 0, 0, 0];
            for (let k = 0; k < SAMPLES * SAMPLES; k++) {
                const at = ((y * SAMPLES + Math.floor(k / SAMPLES)) * raster.side + x * SAMPLES + (k % SAMPLES)) * 4;
                const alpha = raster.rgba[at + 3] ?? 0;
                for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (raster.rgba[at + c] ?? 0) * alpha;
                sum[3] = (sum[3] ?? 0) + alpha;
            }
            const alpha = sum[3] ?? 0;
            if (alpha === 0) continue;
            pixels.set([...sum.slice(0, 3).map(v => Math.round((v / alpha) * 255)), Math.round((alpha / (SAMPLES * SAMPLES)) * 255)], (y * side + x) * 4);
        }
    }
    return { width: side, height: side, pixels };
}

/** A picture of the faces, framed whole. `textureOf` gives a material's texture by its index.
 * Throws when nothing faces the viewer. */
export function renderStill(faces: readonly Face[], textureOf: (index: number) => RgbaImage, view: StillView, size: StillSize): RgbaImage {
    const raster = new Raster(size.side * SAMPLES);
    const placed = placeFaces(faces, view, raster.side, size.margin * SAMPLES);
    if (placed.length === 0) throw new Error('a model with no face to the viewer');
    const image = (f: Face) => (f.material.flags & NJD_FLAG.texture ? textureOf(f.material.texture) : undefined);
    const clear = (f: ViewFace) => (f.face.material.flags & NJD_FLAG.alpha) !== 0;
    for (const f of placed) if (!clear(f)) raster.draw(f, image(f.face), false);
    /* the see-through ones over the rest, the furthest first */
    for (const f of placed.filter(clear).sort((a, b) => a.depth - b.depth)) raster.draw(f, image(f.face), true);
    return average(raster, size.side);
}
