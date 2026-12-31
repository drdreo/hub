/**
 * The drawing side: boxes, paper, shadows and fire with WebGL. It knows nothing about games.
 * Everything is given in view space: the eye is at 0, 0, 0 and looks along -z, one unit is one CSS pixel on the table.
 */
import { chance } from "../print/print";
import type { Matrix } from "../print/space";
import { rgb, type Rgb } from "./labels";
import { TABLE } from "./theme";

const VERSION = "#version 300 es\nprecision highp float;\nprecision highp sampler2DArray;\n";
const LENS = `
uniform vec4 uLens;
vec4 lens(vec3 p) { return vec4(p.xy * uLens.xy, p.z * uLens.z + uLens.w, -p.z); }`;

/** The hole as a distance field: below 0 = air, above 0 = paper. (0, 0) is the middle of the hole, y runs down. */
const HOLE = `
uniform sampler2D uDist; uniform vec4 uRegion;
float dist(vec2 q) { return texture(uDist, (q - uRegion.xy) / uRegion.zw).r; }
vec2 slope(vec2 q) {
    const float e = 0.02;
    return vec2(dist(q + vec2(e, 0)) - dist(q - vec2(e, 0)), dist(q + vec2(0, e)) - dist(q - vec2(0, e))) / (2.0 * e);
}
vec4 under(vec4 above, vec4 below) { return above + (1.0 - above.a) * below; }
// One more sheet of coloured paper with the same hole, a little smaller, and the shadow that it throws.
vec4 ply(vec2 q, vec3 tint, float inset, float w, float grain) {
    float s = dist(q) + inset;
    float a = smoothstep(-w, w, s);
    float dark = smoothstep(-0.03, 0.03, dist(q - vec2(0.05, 0.085)) + inset) * 0.4;
    vec2 g = slope(q);
    float rim = smoothstep(0.03, 0.0, s) * (0.1 + 0.2 * dot(g, vec2(0.5, 0.8)));
    vec3 c = tint * (0.95 + 0.09 * grain) + rim;
    return vec4(c * a, a) + (1.0 - a) * vec4(0, 0, 0, dark);
}`;

const SOLID_V = `${VERSION}${LENS}
in vec3 aAt; in vec3 aNormal; in float aSide;
uniform mat4 uAt; uniform vec3 uSize;
out vec3 vNormal; out vec3 vView; out vec3 vIn; flat out int vSide;
void main() {
    vec4 p = uAt * vec4(aAt * uSize, 1.0);
    vNormal = mat3(uAt) * aNormal; vView = p.xyz; vIn = aAt; vSide = int(aSide);
    gl_Position = lens(p.xyz);
}`;

/** What each side of a solid is made of. */
export const Skin = { front: 1, back: 2, strike: 3, drawer: 4, card: 5, pips: 6 } as const;

const SOLID_F = `${VERSION}${HOLE}
in vec3 vNormal; in vec3 vView; in vec3 vIn; flat in int vSide;
uniform sampler2D uFront; uniform sampler2D uBack; uniform sampler2D uNoise;
uniform int uSkin[6]; uniform vec3 uSize;
uniform vec3 uPaper; uniform vec3 uInk[3]; uniform vec3 uTint; uniform vec3 uTint2;
uniform vec2 uSlip[3]; uniform float uSeed; uniform vec3 uLight; uniform float uShade;
uniform int uCut; uniform vec3 uHole; uniform vec2 uRay; uniform vec2 uSway; uniform float uThick; uniform vec3 uFan;
uniform vec3 uPly[2]; uniform vec2 uInset; uniform vec3 uEdge;
uniform sampler2DArray uLayers; uniform int uCount; uniform float uDeep[8];
out vec4 colour;

/** The scene is printed as well: its ink is as uneven as that of the label, and gone at the same places. */
vec3 used(vec3 c, vec2 p) {
    vec3 n = texture(uNoise, p * 0.9 + uSeed).rgb, fine = texture(uNoise, p * 3.1 + uSeed).rgb;
    c *= 0.93 + 0.1 * n.r + 0.05 * fine.g;
    return mix(c, uPaper, smoothstep(0.72, 0.8, fine.r * 0.62 + n.g * 0.4) * 0.5);
}
/** What you see through the hole. uCut 1 = the scene, 2 = whatever is drawn below. */
vec4 scene(vec2 q, float w, float grain) {
    vec4 c = vec4(0, 0, 0, smoothstep(-0.03, 0.03, dist(q - vec2(0.07, 0.12))) * 0.45);
    vec2 deep = q + uSway * 0.12;
    if (uInset.x > 0.0) c = under(c, ply(deep, uPly[0], uInset.x, w, grain));
    deep = q + uSway * 0.24;
    if (uInset.y > 0.0) c = under(c, ply(deep, uPly[1], uInset.y, w, grain));
    if (uCut == 2) return c;
    vec4 far = vec4(0);
    vec2 p = q * uHole.z;
    vec2 rough = ((texture(uNoise, p * 0.9 + uSeed).xy - 0.5) * 0.007 + (texture(uNoise, p * 3.1).xy - 0.5) * 0.004) / uHole.z;
    for (int i = 0; i < uCount; i++) {
        vec4 l = texture(uLayers, vec3((q + rough + uSway * uDeep[i] - uRegion.xy) / uRegion.zw, float(i)));
        far = l + (1.0 - l.a) * far;
    }
    far.rgb = used(far.rgb, p + uSway * 0.1);
    return under(c, vec4(far.rgb, 1.0));
}
vec4 peep(vec2 q, float s, float w, float grain) {
    vec2 way = uRay * uThick + (q - uFan.xy) * uFan.z;
    float span = length(way), gone = 0.0, wall = 0.0;
    vec2 at = q;
    if (span > 0.001) {
        for (int i = 0; i < 9; i++) {
            float room = -dist(at);
            if (room < 0.004) { wall = 1.0; break; }
            gone += max(room, 0.004) / span;
            if (gone >= 1.0) break;
            at = q + way * gone;
        }
        at = q + way * min(gone, 1.0);
        if (wall < 0.5) { at = q + way; wall = smoothstep(-w, w, dist(at)); }
    }
    vec4 c = wall < 1.0 ? scene(q, w, grain) : vec4(0);
    if (wall > 0.0) {
        // The cut edge of the sheet, dyed through and through.
        float lit = dot(normalize(slope(at) + 0.0001), vec2(0.5, 0.86));
        vec3 e = uEdge * mix(0.5, 1.12, smoothstep(-0.9, 0.9, lit)) + max(lit, 0.0) * 0.1;
        c = mix(c, vec4(e * (0.96 + 0.08 * grain), 1.0), wall);
    }
    return c;
}

vec3 printed(sampler2D sheet, vec2 uv, vec2 size) {
    // Fibres and wear have the same size on a wide strip as on a label.
    vec2 span = size / min(size.x, size.y * 1.6);
    vec2 q = uv * span + uSeed;
    vec3 n = texture(uNoise, q * 0.9).rgb;
    vec3 fine = texture(uNoise, q * 3.1).rgb;
    // The knife was not quite steady and the ink runs into the fibres.
    vec2 rough = (n.xy - 0.5) * 0.0052 + (fine.xy - 0.5) * 0.0024;
    vec3 d = vec3(
        texture(sheet, uv + (rough + uSlip[0]) / span).r,
        texture(sheet, uv + (rough.yx + uSlip[1]) / span).g,
        texture(sheet, uv + (uSlip[2] - rough) / span).b);
    // Corners and edges are rubbed off, down to the paper.
    vec2 e = min(uv, 1.0 - uv) * span;
    float edge = min(e.x, e.y), corner = e.x + e.y;
    float worn = smoothstep(0.03, 0.0, edge - (n.b - 0.42) * 0.05) + smoothstep(0.11, 0.03, corner - (fine.b - 0.5) * 0.09);
    float specks = smoothstep(0.71, 0.8, fine.r * 0.62 + n.g * 0.4);
    d *= (1.0 - clamp(worn, 0.0, 1.0) * 0.8) * (1.0 - specks * 0.28) * (0.93 + 0.1 * n.r);
    vec3 c = uPaper * (0.955 + 0.07 * fine.g);
    for (int i = 0; i < 3; i++) c *= mix(vec3(1.0), uInk[i], clamp(d[i], 0.0, 1.0));
    return mix(c, uPaper * 1.04, smoothstep(0.012, 0.0, edge) * 0.6);
}
float dotAt(vec2 p, vec2 at, float r) { float d = length(p - at); return smoothstep(r + fwidth(d), r - fwidth(d), d); }

void main() {
    vec3 n = normalize(vNormal);
    int skin = uSkin[vSide];
    vec3 c;
    vec2 q = (vec2(vIn.x, -vIn.y * uSize.y / uSize.x) - uHole.xy) / uHole.z;
    float s = dist(q), soft = fwidth(q.y) * 0.75 + 0.0005, sheet = 1.0;
    if (uCut > 0 && skin == 1) sheet = smoothstep(-soft, soft, s);
    if (skin == 1) c = printed(uFront, vIn.xy + 0.5, uSize.xy);
    else if (skin == 2) c = printed(uBack, vec2(0.5 - vIn.x, vIn.y + 0.5), uSize.xy);
    else if (skin == 3) {
        // The strip to strike a match on: small dots of brown phosphorus.
        vec2 p = vec2(vIn.y * uSize.y, vIn.z * uSize.z) / uSize.z;
        vec2 g = p * 9.0; g.x += mod(floor(g.y), 2.0) * 0.5;
        float grit = texture(uNoise, p * 0.7 + uSeed).r;
        c = mix(vec3(0.27, 0.15, 0.13), vec3(0.42, 0.25, 0.2), dotAt(fract(g), vec2(0.5), 0.27) * step(0.3, grit));
        float rubbed = smoothstep(0.6, 0.8, texture(uNoise, vec2(p.x * 0.16, p.y * 0.9) + uSeed).g);
        c = mix(c, vec3(0.6, 0.46, 0.38), rubbed * 0.5);
        c = mix(c, uPaper, step(0.42, abs(vIn.z)));
    } else if (skin == 4) {
        vec2 p = vec2((0.5 - abs(vIn.x)) * uSize.x, (0.5 - abs(vIn.z)) * uSize.z) / uSize.z;
        float in1 = min(p.x, p.y);
        c = uPaper * 0.93;
        c = mix(c, uTint * 0.35, smoothstep(0.085, 0.1, in1));
        c = mix(c, uTint * (0.9 + 0.12 * texture(uNoise, vIn.xz * 0.8 + uSeed).r), smoothstep(0.125, 0.14, in1));
    } else if (skin == 6) {
        // A die. Opposite sides make seven.
        vec2 p = vSide < 2 ? vIn.xy : vSide < 4 ? vIn.yz : vIn.xz;
        int v = vSide == 0 ? 5 : vSide == 1 ? 2 : vSide == 2 ? 3 : vSide == 3 ? 4 : vSide == 4 ? 6 : 1;
        float r = 0.092, a = 0.0;
        if (v == 1 || v == 3 || v == 5) a += dotAt(p, vec2(0), v == 1 ? 0.14 : r);
        if (v > 1) a += dotAt(p, vec2(-0.27), r) + dotAt(p, vec2(0.27), r);
        if (v > 3) a += dotAt(p, vec2(-0.27, 0.27), r) + dotAt(p, vec2(0.27, -0.27), r);
        if (v == 6) a += dotAt(p, vec2(-0.27, 0), r) + dotAt(p, vec2(0.27, 0), r);
        float k = texture(uNoise, p * 0.7 + uSeed + float(v) * 0.13).r;
        c = mix(uTint * (0.95 + 0.09 * k), uTint2, min(a, 1.0));
        vec2 q = abs(p);
        float rim = max(q.x, q.y) + (k - 0.5) * 0.014, w = fwidth(rim);
        c = mix(c, uTint2, smoothstep(0.462 - w, 0.462 + w, rim));
    } else c = uTint * (0.95 + 0.09 * texture(uNoise, vView.xy / 230.0 + vIn.yz).r);

    vec3 to = normalize(uLight - vView);
    float lit = max(dot(n, to), 0.0);
    float sheen = pow(max(dot(n, normalize(to + normalize(-vView))), 0.0), 42.0) * 0.13;
    c = c * mix(vec3(0.50, 0.42, 0.47), vec3(1.03, 1.015, 0.975), smoothstep(-0.05, 0.82, lit)) + sheen;
    if (sheet < 1.0 || (uCut > 0 && skin == 1 && s < 0.05)) {
        // The front edge catches the light where it faces the lamp.
        c += smoothstep(0.035, 0.0, s) * dot(slope(q), vec2(-0.5, -0.86)) * -0.16;
    }
    colour = vec4(c, 1.0);
    if (sheet < 1.0) colour = mix(peep(q, s, soft, texture(uNoise, q * 0.8 + uSeed).g), colour, sheet);
    colour.rgb *= uShade;
}`;

const FLAT_V = `${VERSION}${LENS}
in vec3 aAt;
uniform mat4 uAt; uniform vec3 uSize;
out vec2 vUv; out vec3 vView;
void main() {
    vUv = aAt.xy + 0.5;
    vec4 p = uAt * vec4(aAt.xy * uSize.xy, 0.0, 1.0);
    vView = p.xyz;
    gl_Position = lens(p.xyz);
}`;

const FLAT_F = `${VERSION}
in vec2 vUv; in vec3 vView;
uniform sampler2D uTex; uniform sampler2D uNoise;
uniform int uKind; uniform vec4 uTint; uniform vec4 uMore; uniform vec3 uSize; uniform float uBeat;
uniform vec3 uFire[3];
out vec4 colour;

float tongue(vec2 p, float beat) {
    p.x += (sin(p.y * 4.6 - beat * 2.4) * 0.2 + sin(p.y * 9.0 - beat * 1.3) * 0.07) * p.y;
    return 0.98 * pow(clamp(p.y + 0.015, 0.0, 1.0), 0.44) * pow(clamp(1.0 - p.y, 0.0, 1.0), 0.95) - abs(p.x);
}
float cutAt(float d) { float w = fwidth(d); return smoothstep(-w, w, d); }

void main() {
    if (uKind == 0) {                       // a sheet of cut paper with colours
        vec2 jig = (texture(uNoise, vUv * 1.6 + uBeat * 0.37).xy - 0.5) * uMore.x;
        vec4 c = texture(uTex, vUv + jig);
        float n = texture(uNoise, vUv * uMore.yz).g;
        c.rgb *= uTint.rgb * (0.95 + 0.09 * n);
        // The light catches the cut edge of the paper.
        if (uMore.w > 0.0) c.rgb += clamp(c.a - texture(uTex, vUv + jig + vec2(-uMore.w, uMore.w)).a, 0.0, 1.0) * (c.rgb * 0.5 + vec3(0.13, 0.12, 0.09));
        colour = c * uTint.a;
    } else if (uKind == 1) {                // only its outline, for shadows
        colour = uTint * texture(uTex, vUv).a;
    } else if (uKind == 2) {                // fire
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float a = cutAt(tongue(p, uBeat));
        float b = cutAt(tongue(vec2(p.x * 1.5, p.y * 1.5 - 0.02), uBeat + 2.0));
        float c = cutAt(tongue(vec2(p.x * 2.8, p.y * 2.9 - 0.05), uBeat + 4.0));
        colour = vec4(mix(mix(uFire[0], uFire[1], b), uFire[2], c), 1.0) * a * uTint.a;
    } else if (uKind == 6) {                // the opening of the drawer: the scene below, in the shadow of the walls
        vec2 a = vec2(vUv.x, 1.0 - vUv.y) * uSize.xy / min(uSize.x, uSize.y), b = uSize.xy / min(uSize.x, uSize.y) - a;
        float dark = smoothstep(0.34, 0.0, a.y) * 0.5 + smoothstep(0.26, 0.0, a.x) * 0.36 + smoothstep(0.1, 0.0, min(b.x, b.y)) * 0.2;
        colour = vec4(0.03, 0.01, 0.02, 1.0) * min(dark, 0.7) * uTint.a;
    } else {                                // plain card
        float n = texture(uNoise, vUv * uMore.yz + uMore.x).g;
        colour = vec4(uTint.rgb * (0.95 + 0.09 * n), 1.0) * uTint.a;
    }
}`;

const SHADOW_V = `${VERSION}${LENS}
in vec3 aAt;
uniform mat4 uAt; uniform mat4 uTable; uniform vec3 uSize; uniform vec3 uSun; uniform float uOn;
void main() {
    vec3 p = (uAt * vec4(aAt * uSize, 1.0)).xyz;
    float k = max(p.z - uOn, 0.0) / uSun.z;
    gl_Position = lens((uTable * vec4(p.xy - uSun.xy * k, uOn + 0.4, 1.0)).xyz);
}`;
const SHADOW_F = `${VERSION}uniform vec4 uTint; out vec4 colour; void main() { colour = uTint; }`;

/** The table: one sheet of heavy dyed card, with a fine grain and a few fibres. Drawn once for each size of the window. */
const WOOD_V = `${VERSION}in vec3 aAt; out vec2 vUv; void main() { vUv = aAt.xy + 0.5; gl_Position = vec4(aAt.xy * 2.0, 0.0, 1.0); }`;
const WOOD_F = `${VERSION}
in vec2 vUv; uniform vec2 uArea; uniform vec3 uCard; out vec4 colour;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
    vec2 p = vUv * uArea;
    float v = (noise(p * 0.9) + noise(p * 0.45 + 7.0) - 1.0) * 0.026 + (noise(p * 0.02) - 0.5) * 0.012;
    // Fibres: short curved lines, one in some of the squares.
    for (int i = 0; i < 2; i++) {
        vec2 g = p / 46.0 + float(i) * 0.5, id = floor(g), f = fract(g) - 0.5;
        float a = hash(id + float(i) * 31.0) * 6.28, k = hash(id.yx + 5.0);
        f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
        float d = abs(f.y - f.x * f.x * 1.3 + 0.05);
        v += step(k, 0.5) * smoothstep(0.02, 0.008, d) * step(abs(f.x), 0.13 + k * 0.2) * (i == 0 ? 0.045 : -0.05);
    }
    colour = vec4(uCard * (1.0 + v), 1.0);
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
    program: WebGLProgram;
    u: Uniforms;
}

// Cube with its normal and the number of its side: +z, -z, +x, -x, +y, -y.
function solidData() {
    const out: number[] = [];
    const sides: [number[], number[], number[]][] = [
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
        [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        [[-1, 0, 0], [0, -1, 0], [0, 0, 1]],
        [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],
        [[0, -1, 0], [1, 0, 0], [0, 0, 1]]
    ]; // prettier-ignore
    sides.forEach(([n, a, b], side) => {
        for (const [i, j] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, -1],
            [1, 1],
            [-1, 1]
        ] as const) {
            out.push(...[0, 1, 2].map(k => (n[k]! + a[k]! * i + b[k]! * j) / 2), ...n, side);
        }
    });
    return new Float32Array(out);
}

export interface Look {
    paper: Rgb;
    inks: [Rgb, Rgb, Rgb];
    tint: Rgb;
    tint2?: Rgb;
    seed: number;
    /** How far the plates have slipped. */
    slip: [number, number, number, number, number, number];
    front?: WebGLTexture | undefined;
    back?: WebGLTexture | undefined;
    shade: number;
    peek?: Peek | undefined;
}
/** The hole in the front of a box and what is behind it. */
export interface Peek {
    dist: WebGLTexture;
    layers: WebGLTexture;
    deep: Float32Array;
    /** The part of the scene that the textures hold: left, top, width, height. */
    region: [number, number, number, number];
    /** Middle of the hole and the unit of the scene, in widths of the box from its middle. */
    hole: [number, number, number];
    /** How far you see to the side for each unit of depth, for the edge and for the scene. */
    ray: [number, number];
    sway: [number, number];
    thick: number;
    /** The far side of the front looks smaller: seen from which point, and how much. */
    fan: [number, number, number];
    plies: [Rgb, Rgb];
    inset: [number, number];
    edge: Rgb;
    /** The scene is on another canvas below. */
    open: boolean;
}

const SAMPLES = 6;
/** Where the lamp stands, seen from the table. */
const SUN = [-0.44, 0.5, 0.86] as const;

export class Stage {
    readonly gl: WebGL2RenderingContext;
    width = 0;
    height = 0;
    dpr = 1;
    /** The table lamp in view space. */
    light: [number, number, number] = [0, 0, 0];
    private readonly solidP: Program;
    private readonly flatP: Program;
    private readonly shadowP: Program;
    private readonly noise: WebGLTexture;
    private readonly white: WebGLTexture;
    private readonly woodP: Program;
    private wood: { texture: WebGLTexture; width: number; height: number; scale: number } | undefined;
    private lensNow = new Float32Array(4);
    private using: WebGLProgram | undefined;

    static create(canvas: HTMLCanvasElement) {
        const gl = canvas.getContext("webgl2", {
            alpha: true,
            antialias: true,
            stencil: true,
            depth: true,
            powerPreference: "high-performance"
        });
        if (!gl) return undefined;
        try {
            return new Stage(canvas, gl);
        } catch (error) {
            // This graphics chip cannot draw the boxes. The plain list stays.
            console.error(error);
            return undefined;
        }
    }

    private constructor(
        readonly canvas: HTMLCanvasElement,
        gl: WebGL2RenderingContext
    ) {
        this.gl = gl;
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, solidData(), gl.STATIC_DRAW);
        [3, 3, 1].forEach((size, i) => {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, [0, 12, 24][i]!);
        });
        this.solidP = this.program(SOLID_V, SOLID_F);
        this.flatP = this.program(FLAT_V, FLAT_F);
        this.shadowP = this.program(SHADOW_V, SHADOW_F);
        this.woodP = this.program(WOOD_V, WOOD_F);
        this.noise = this.makeNoise();
        this.white = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.white);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const { program, u } of [this.solidP, this.flatP]) {
            gl.useProgram(program);
            gl.uniform1i(u["uFront"] ?? null, 0);
            gl.uniform1i(u["uTex"] ?? null, 0);
            gl.uniform1i(u["uBack"] ?? null, 1);
            gl.uniform1i(u["uNoise"] ?? null, 2);
            gl.uniform1i(u["uDist"] ?? null, 3);
            gl.uniform1i(u["uLayers"] ?? null, 4);
        }
    }

    private program(vertex: string, fragment: string): Program {
        const { gl } = this;
        const program = gl.createProgram();
        for (const [type, source] of [
            [gl.VERTEX_SHADER, vertex],
            [gl.FRAGMENT_SHADER, fragment]
        ] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
        }
        ["aAt", "aNormal", "aSide"].forEach((name, i) => gl.bindAttribLocation(program, i, name));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const logs = gl.getAttachedShaders(program)!.map(shader => gl.getShaderInfoLog(shader));
            throw new Error(logs.join("\n"));
        }
        // The program keeps what it needs.
        for (const shader of gl.getAttachedShaders(program)!) gl.deleteShader(shader);
        const u: Uniforms = {};
        const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
        for (let i = 0; i < count; i++) {
            const name = gl.getActiveUniform(program, i)!.name;
            u[name.replace("[0]", "")] = gl.getUniformLocation(program, name);
        }
        return { program, u };
    }

    /** Fibres and specks for paper and ink. */
    private makeNoise() {
        const { gl } = this;
        const size = 256;
        const random = chance(11);
        const layers = [0, 1, 2].map(layer => {
            const out = new Float32Array(size * size);
            for (const [cells, weight] of [
                [16 << layer, 0.4],
                [64, 0.35],
                [128, 0.25]
            ] as const) {
                const grid = Float32Array.from({ length: cells * cells }, random);
                for (let y = 0; y < size; y++) {
                    for (let x = 0; x < size; x++) {
                        const [gx, gy] = [(x / size) * cells, (y / size) * cells];
                        const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
                        const [fx, fy] = [gx - ix, gy - iy];
                        const g = (a: number, b: number) =>
                            grid[((iy + b) % cells) * cells + ((ix + a) % cells)]!;
                        const top = g(0, 0) + (g(1, 0) - g(0, 0)) * fx;
                        const low = g(0, 1) + (g(1, 1) - g(0, 1)) * fx;
                        out[y * size + x]! += (top + (low - top) * fy) * weight;
                    }
                }
            }
            return out;
        });
        const data = new Uint8Array(size * size * 4);
        for (let i = 0; i < size * size; i++) {
            for (let c = 0; c < 3; c++)
                data[i * 4 + c] = Math.min(255, Math.max(0, (layers[c]![i]! - 0.5) * 420 + 128));
            data[i * 4 + 3] = 255;
        }
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        return texture;
    }

    resize(width: number, height: number, woodArea: [number, number]) {
        this.width = width;
        this.height = height;
        this.dpr = Math.min(2, devicePixelRatio || 1);
        this.canvas.width = Math.round(width * this.dpr);
        this.canvas.height = Math.round(height * this.dpr);
        this.makeWood(...woodArea);
    }

    private makeWood(width: number, height: number) {
        const { gl } = this;
        const { program, u } = this.woodP;
        const scale = Math.min(this.dpr, 4000 / Math.max(width, height));
        // A window that gets smaller, or a bar of the browser that comes and goes, needs no new sheet.
        const { wood } = this;
        if (wood && wood.width >= width && wood.height >= height && wood.scale >= scale) return;
        const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
        const texture = wood?.texture ?? gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const target = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(program);
        gl.uniform2f(u["uArea"]!, width, height);
        gl.uniform3fv(u["uCard"]!, rgb(TABLE.card));
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(target);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.using = undefined;
        this.wood = { texture, width, height, scale };
    }

    /** Puts a drawing on the graphics chip. */
    upload(source: HTMLCanvasElement, texture = this.gl.createTexture()) {
        const { gl } = this;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }

    /** A picture of numbers, one for each point. */
    numbers(data: Float32Array, width: number, height: number, texture = this.gl.createTexture()) {
        const { gl } = this;
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, width, height, 0, gl.RED, gl.FLOAT, data);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }
    /** A pile of empty pictures. */
    pile(width: number, height: number, count: number) {
        const { gl } = this;
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, width, height, count);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    }
    onPile(texture: WebGLTexture, index: number, source: HTMLCanvasElement) {
        const { gl } = this;
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        const [w, h] = [source.width, source.height];
        gl.texSubImage3D(
            gl.TEXTURE_2D_ARRAY,
            0,
            0,
            0,
            index,
            w,
            h,
            1,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            source
        );
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    }

    begin() {
        const { gl } = this;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.stencilMask(0xff);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.noise);
        this.using = undefined;
    }

    /** `long` is the length of the lens in pixels, near and far cut the depth. */
    lens(long: number, near: number, far: number) {
        this.lensNow.set([
            (2 * long) / this.width,
            (2 * long) / this.height,
            -(far + near) / (far - near),
            (-2 * far * near) / (far - near)
        ]);
        this.using = undefined;
    }
    clearDepth() {
        this.gl.depthMask(true);
        this.gl.clear(this.gl.DEPTH_BUFFER_BIT);
    }

    private use(p: Program) {
        const { gl } = this;
        if (this.using !== p.program) {
            gl.useProgram(p.program);
            gl.uniform4fv(p.u["uLens"]!, this.lensNow);
            this.using = p.program;
        }
        return p.u;
    }

    solid(at: Matrix, size: [number, number, number], skins: number[], look: Look, top = false) {
        const { gl } = this;
        const u = this.use(this.solidP);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.enable(gl.CULL_FACE);
        if (look.peek?.open) gl.enable(gl.BLEND);
        else gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, look.front ?? this.white);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, look.back ?? this.white);
        gl.uniformMatrix4fv(u["uAt"]!, false, at);
        gl.uniform3fv(u["uSize"]!, size);
        gl.uniform1iv(u["uSkin"]!, skins);
        gl.uniform3fv(u["uPaper"]!, look.paper);
        gl.uniform3fv(u["uInk"]!, look.inks.flat());
        gl.uniform3fv(u["uTint"]!, look.tint);
        gl.uniform3fv(u["uTint2"]!, look.tint2 ?? look.tint);
        gl.uniform2fv(u["uSlip"]!, look.slip);
        gl.uniform1f(u["uSeed"]!, look.seed);
        gl.uniform1f(u["uShade"]!, look.shade);
        gl.uniform3fv(u["uLight"]!, this.light);
        const { peek } = look;
        gl.uniform1i(u["uCut"]!, peek ? (peek.open ? 2 : 1) : 0);
        if (peek) {
            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, peek.dist);
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, peek.layers);
            gl.uniform4fv(u["uRegion"]!, peek.region);
            gl.uniform3fv(u["uHole"]!, peek.hole);
            gl.uniform2fv(u["uRay"]!, peek.ray);
            gl.uniform2fv(u["uSway"]!, peek.sway);
            gl.uniform1f(u["uThick"]!, peek.thick);
            gl.uniform3fv(u["uFan"]!, peek.fan);
            gl.uniform3fv(u["uPly"]!, peek.plies.flat());
            gl.uniform2fv(u["uInset"]!, peek.inset);
            gl.uniform3fv(u["uEdge"]!, peek.edge);
            gl.uniform1i(u["uCount"]!, peek.deep.length);
            gl.uniform1fv(u["uDeep"]!, peek.deep);
        }
        if (top) {
            // Remember where the tops of the boxes are: a lifted box throws its shadow on them too.
            gl.enable(gl.STENCIL_TEST);
            gl.stencilMask(0x40);
            gl.stencilFunc(gl.ALWAYS, 0x40, 0xff);
            gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 36);
        if (top) gl.disable(gl.STENCIL_TEST);
    }

    /** A sheet of paper that lies in space. */
    flat(
        at: Matrix,
        width: number,
        height: number,
        o: {
            kind?: 0 | 1 | 2 | 4 | 6;
            texture?: WebGLTexture | undefined;
            tint?: Rgb;
            alpha?: number;
            more?: [number, number, number, number];
            beat?: number;
            fire?: [Rgb, Rgb, Rgb];
            /** Hides what is behind it, and is hidden. */
            depth?: boolean;
            /** Is only hidden. */
            behind?: boolean;
            /** Adds light instead of covering. */
            light?: boolean;
        }
    ) {
        const { gl } = this;
        const u = this.use(this.flatP);
        if (o.depth || o.behind) gl.enable(gl.DEPTH_TEST);
        else gl.disable(gl.DEPTH_TEST);
        gl.depthMask(!!o.depth);
        gl.disable(gl.CULL_FACE);
        const kind = o.kind ?? 0;
        // The opening replaces what is there, the canvas below shows through it.
        if (kind === 6) gl.disable(gl.BLEND);
        else gl.enable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, o.texture ?? this.white);
        gl.uniformMatrix4fv(u["uAt"]!, false, at);
        gl.uniform3f(u["uSize"]!, width, height, 0);
        gl.uniform1i(u["uKind"]!, kind);
        const alpha = o.alpha ?? 1;
        const tint = o.tint ?? [1, 1, 1];
        const pre = kind === 1 ? alpha : 1;
        gl.uniform4f(u["uTint"]!, tint[0] * pre, tint[1] * pre, tint[2] * pre, o.light ? 0 : alpha);
        gl.uniform4fv(u["uMore"]!, o.more ?? [0, 2, 2, 0]);
        gl.uniform1f(u["uBeat"]!, o.beat ?? 0);
        if (o.fire) gl.uniform3fv(u["uFire"]!, o.fire.flat());
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    table(at: Matrix, shade: Rgb) {
        const wood = this.wood!;
        this.flat(at, wood.width, wood.height, {
            texture: wood.texture,
            tint: shade,
            more: [0, wood.width / 60, wood.height / 60, 0]
        });
    }

    /**
     * Shadows of solids on the plane z = `on` of the table. The lamp has a size, so a box that is lifted higher gets
     * a softer edge. `tops` = only where the tops of the boxes are.
     */
    shadows(
        table: Matrix,
        on: number,
        tops: boolean,
        strength: number,
        draw: (cast: (at: Matrix, size: [number, number, number]) => void) => void
    ) {
        const { gl } = this;
        const u = this.use(this.shadowP);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0x3f);
        gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.uniformMatrix4fv(u["uTable"]!, false, table);
        gl.uniform1f(u["uOn"]!, on);
        const alpha = 1 - (1 - strength) ** (1 / SAMPLES);
        const [r, g, b] = rgb(TABLE.shadow);
        gl.uniform4f(u["uTint"]!, r * alpha, g * alpha, b * alpha, alpha);
        for (let i = 0; i < SAMPLES; i++) {
            const bit = 1 << i;
            const angle = i * 2.4;
            const wide = 0.055 * Math.sqrt((i + 0.5) / SAMPLES);
            gl.uniform3f(
                u["uSun"]!,
                SUN[0] + Math.cos(angle) * wide,
                SUN[1] + Math.sin(angle) * wide,
                SUN[2]
            );
            // Each part of the lamp darkens a place once, however many boxes stand in its way.
            gl.stencilFunc(gl.EQUAL, tops ? 0x40 : 0, tops ? 0x40 | bit : bit);
            gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
            gl.stencilMask(bit);
            draw((at, size) => {
                gl.uniformMatrix4fv(u["uAt"]!, false, at);
                gl.uniform3fv(u["uSize"]!, size);
                gl.drawArrays(gl.TRIANGLES, 0, 36);
            });
        }
        gl.disable(gl.STENCIL_TEST);
    }
}
