/** Tools the three takes share: numerals as a distance field, the crank, name tags, camera framing and the buttons. */
import {
    BoxGeometry,
    CanvasTexture,
    CapsuleGeometry,
    Color,
    DataTexture,
    DataUtils,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    PlaneGeometry,
    RedFormat,
    SRGBColorSpace,
    Vector3,
    type IUniform,
    type Material,
    type MeshLambertMaterialParameters,
    type MeshStandardMaterial
} from "three";
import type { Pass } from "postprocessing";
import { LOOKS } from "../../src/acts/base/index.ts";
import { bustChance, canOwe, type Player } from "../../src/game/engine.ts";
import type { Ctx, View } from "../../src/stage/act.ts";
import { ease, type Ease } from "../../src/stage/clock.ts";
import type { Director } from "../../src/stage/director.ts";
import type { Stage } from "../../src/stage/stage.ts";

export const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
};

/** Fonts come from Google. Without a network the fallback in the font string has to do. */
export const fonts = (...specs: string[]) =>
    Promise.race([
        Promise.all(specs.map(f => document.fonts.load(f, "OWE DRAHN 0123456789"))).catch(() => {}),
        new Promise(r => setTimeout(r, 3000))
    ]);

/** Draw text so its ink exactly fills a box, like wood type cut to measure. */
export function fitText(
    g: CanvasRenderingContext2D,
    text: string,
    font: string,
    x: number,
    y: number,
    w: number,
    h: number
) {
    g.save();
    g.font = font;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    const m = g.measureText(text),
        l = m.actualBoundingBoxLeft,
        a = m.actualBoundingBoxAscent;
    g.translate(x, y);
    g.scale(w / (l + m.actualBoundingBoxRight), h / (a + m.actualBoundingBoxDescent));
    g.fillText(text, l, a);
    g.restore();
}

const INF = 1e20;
function edt1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number) {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
        let s: number;
        do {
            const r = v[k]!;
            s = (f[q]! - f[r]! + q * q - r * r) / (q - r) / 2;
        } while (s <= z[k]! && --k > -1);
        v[++k] = q;
        z[k] = s;
        z[k + 1] = INF;
    }
    for (let q = 0, j = 0; q < n; q++) {
        while (z[j + 1]! < q) j++;
        const r = v[j]!;
        d[q] = f[r]! + (q - r) ** 2;
    }
}
function edt(grid: Float64Array, n: number) {
    const f = new Float64Array(n),
        d = new Float64Array(n),
        v = new Int32Array(n),
        z = new Float64Array(n + 1);
    for (let x = 0; x < n; x++) {
        for (let y = 0; y < n; y++) f[y] = grid[y * n + x]!;
        edt1d(f, d, v, z, n);
        for (let y = 0; y < n; y++) grid[y * n + x] = d[y]!;
    }
    for (let y = 0; y < n; y++) {
        edt1d(grid.subarray(y * n, y * n + n) as Float64Array, d, v, z, n);
        grid.set(d, y * n);
    }
}

export interface Atlas {
    tex: DataTexture;
    /** GLSL: `float glyph(float n, vec2 p)`, the distance to numeral n at p, in table units, negative inside. */ glsl: string;
}
const COLS = 6,
    ROWS = 4;
/** The numerals 0 to 21 (15 plus the worst last roll) as signed distances. A cell spans `half` units each way. */
export function numerals(
    font: (n: number) => string,
    box: (n: number) => [number, number],
    half: number,
    N = 192
): Atlas {
    const W = COLS * N,
        data = new Uint16Array(W * ROWS * N),
        c = Object.assign(document.createElement("canvas"), { width: N, height: N }),
        g = c.getContext("2d", { willReadFrequently: true })!,
        unit = N / (2 * half),
        out = new Float64Array(N * N),
        inn = new Float64Array(N * N);
    for (let n = 0; n <= 21; n++) {
        const [w, h] = box(n).map(s => s * unit) as [number, number];
        g.clearRect(0, 0, N, N);
        fitText(g, String(n), font(n), (N - w) / 2, (N - h) / 2, w, h);
        const px = g.getImageData(0, 0, N, N).data;
        for (let i = 0; i < N * N; i++) {
            const a = px[i * 4 + 3]! / 255,
                d = 0.5 - a;
            out[i] = a === 1 ? 0 : a === 0 ? INF : Math.max(0, d) ** 2;
            inn[i] = a === 1 ? INF : a === 0 ? 0 : Math.max(0, -d) ** 2;
        }
        edt(out, N);
        edt(inn, N);
        const cx = (n % COLS) * N,
            cy = Math.floor(n / COLS) * N;
        for (let y = 0; y < N; y++)
            for (let x = 0; x < N; x++) {
                const i = y * N + x;
                data[(cy + y) * W + cx + x] = DataUtils.toHalfFloat(
                    (Math.sqrt(out[i]!) - Math.sqrt(inn[i]!)) / unit
                );
            }
    }
    const tex = new DataTexture(data, W, ROWS * N, RedFormat, HalfFloatType);
    tex.minFilter = tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    const e = (0.5 - 1 / N).toFixed(5);
    return {
        tex,
        glsl: /* glsl */ `
uniform sampler2D uGlyphs;
float glyph(float n, vec2 p){
    n = clamp(n, 0., 21.);
    vec2 q = vec2(p.x, -p.y) / ${(2 * half).toFixed(3)}, c = clamp(q, -${e}, ${e});
    vec2 cell = vec2(mod(n, ${COLS}.), floor(n / ${COLS}.));
    return textureLod(uGlyphs, (cell + .5 + c) / vec2(${COLS}., ${ROWS}.), 0.).r + length(q - c) * ${(
            2 * half
        ).toFixed(3)};
}`
    };
}

export type Uniforms = Record<string, IUniform>;
/**
 * A material that ignores the usual colours: `body` sets `px` itself. It can read L (how lit, 0 to 1, shadows included),
 * W (world position), O (position on the object) and No (normal on the object).
 */
export function litMaterial(
    body: string,
    uniforms: Uniforms = {},
    p: MeshLambertMaterialParameters = {},
    head = ""
) {
    const m = new MeshLambertMaterial({ color: "#fff", ...p });
    m.onBeforeCompile = s => {
        Object.assign(s.uniforms, uniforms);
        const v = "varying vec3 W; varying vec3 O; varying vec3 No;";
        s.vertexShader = s.vertexShader
            .replace("#include <common>", `#include <common>\n${v}`)
            .replace(
                "#include <project_vertex>",
                "#include <project_vertex>\nW = (modelMatrix * vec4(transformed, 1.)).xyz; O = position; No = normal;"
            );
        s.fragmentShader = s.fragmentShader
            .replace("#include <common>", `#include <common>\n${v}\n${head}`)
            .replace(
                "#include <opaque_fragment>",
                `float L = clamp(outgoingLight.r / max(diffuseColor.r, .02), 0., 1.); vec3 px = vec3(0.);\n${body}\ngl_FragColor = vec4(px, diffuseColor.a);`
            );
    };
    m.customProgramCacheKey = () => body + head;
    return m;
}

/** Print with our own last pass: bloom, vignette and the tone curve have no business in a flat picture. */
export function ownPress(stage: Stage, pass: Pass) {
    for (const p of stage.composer.passes.slice(1)) p.enabled = false;
    stage.bloom.update = () => {};
    stage.composer.multisampling = stage.quality === "high" ? 4 : 0;
    stage.composer.addPass(pass);
}

/** Where a seat is, as an angle on the floor. */
export const sector = (ctx: Ctx, id: string) => {
    const s = ctx.seat(id).pos;
    return Math.atan2(s.z, s.x);
};
export const shortWay = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** The number everything hangs on. Fractional while it is being cranked. */
export class Crank {
    c = 0;
    private run = 0;
    set(n: number) {
        this.run++;
        this.c = n;
    }
    to(ctx: Ctx, n: number, ms: number, e: Ease = ease.inOut) {
        const run = ++this.run,
            from = this.c;
        return ctx.clock.tween(
            ms,
            k => {
                if (run === this.run) this.c = mix(from, n, k);
            },
            e
        );
    }
}

/** Finds the plain pawns and the die, so a take can dress them without touching how they move. */
export function dress(
    ctx: Ctx,
    pawn: (m: Mesh, look: number) => void,
    die: (m: Mesh<BoxGeometry, Material[]>) => void
) {
    for (const o of [...ctx.stage.scene.children]) {
        const m = o as Mesh;
        if (!m.isMesh || m.userData["dressed"]) continue;
        if (m.geometry instanceof CapsuleGeometry) {
            const hex = (m.material as MeshStandardMaterial).color.getHex();
            m.userData["dressed"] = true;
            m.userData["look"] = LOOKS.findIndex(l => new Color(l).getHex() === hex);
            pawn(m, m.userData["look"]);
        } else if (m === ctx.shared["die"] && Array.isArray(m.material)) {
            m.userData["dressed"] = true;
            die(m as unknown as Mesh<BoxGeometry, Material[]>);
        }
    }
}

/** A name and its lives, lying on the floor beside the seat and always readable from where I sit. */
export class Tags {
    private all = new Map<
        string,
        { m: Mesh<PlaneGeometry, MeshBasicMaterial>; g: CanvasRenderingContext2D; key: string }
    >();
    constructor(
        private o: {
            /** size on the floor */ w: number;
            h: number;
            px?: number;
            y?: number;
            gap?: number;
            /** On a phone, keep labels inside this half width. */ edge?: number;
            draw(
                g: CanvasRenderingContext2D,
                p: Player,
                on: boolean,
                w: number,
                h: number,
                v: View
            ): void;
            setup?(m: Mesh<PlaneGeometry, MeshBasicMaterial>): void;
        }
    ) {}
    update(ctx: Ctx) {
        const v = ctx.view(),
            { w, h, px = 96, y = 0.02, gap = 1.25, edge = 99 } = this.o;
        for (const [id, t] of this.all)
            if (!v.players.some(p => p.id === id)) {
                t.m.removeFromParent();
                t.m.material.map?.dispose();
                this.all.delete(id);
            }
        for (const p of v.players) {
            let t = this.all.get(p.id);
            if (!t) {
                const c = Object.assign(document.createElement("canvas"), {
                        width: w * px,
                        height: h * px
                    }),
                    map = new CanvasTexture(c);
                map.minFilter = LinearMipmapLinearFilter;
                map.colorSpace = SRGBColorSpace;
                map.anisotropy = 8;
                const m = new Mesh(
                    new PlaneGeometry(w, h).rotateX(-Math.PI / 2),
                    new MeshBasicMaterial({ map, transparent: true, depthWrite: false })
                );
                m.renderOrder = 5;
                this.o.setup?.(m);
                ctx.stage.scene.add(m);
                this.all.set(p.id, (t = { m, g: c.getContext("2d")!, key: "" }));
            }
            t.m.scale.setScalar(ctx.stage.camera.aspect > 1 ? 1 : 1.18);
            const on = v.turn === p.id,
                s = ctx.seat(p.id).pos,
                far = s.z < -0.5 ? -1 : 1,
                key = [p.name, p.lives, on, v.phase, p.ready, v.winner].join();
            // Wide screens have no room above and below, so those labels stand beside their figure.
            if (ctx.stage.camera.aspect > 1 && Math.abs(s.x) < 5.6)
                t.m.position.set(s.x + (s.x > 1 ? 1 : -1) * (w * 0.5 + 0.75), y, s.z - far * 0.1);
            else {
                const x =
                    ctx.stage.camera.aspect > 1 ? s.x : clamp(s.x, w * 0.59 - edge, edge - w * 0.59);
                t.m.position.set(x, y, s.z + far * gap + (far < 0 ? -0.75 : 0.1));
            }
            if (key !== t.key) {
                t.key = key;
                t.g.clearRect(0, 0, w * px, h * px);
                this.o.draw(t.g, p, on, w * px, h * px, v);
                t.m.material.map!.needsUpdate = true;
            }
        }
    }
}

/** Frame `half` units either side of the centre on a phone, and the whole table on a wide screen. */
export function frame(
    ctx: Ctx,
    half: number,
    steep: [phone: number, wide: number],
    wideDist: number,
    lookZ: [number, number] = [0, 0]
) {
    let last = 0;
    return () => {
        const a = ctx.stage.camera.aspect;
        if (Math.abs(a - last) < 0.01) return;
        const first = !last;
        last = a;
        const tall = a < 1,
            pull = Math.max(1, 1.18 / Math.max(0.42, a)) ** 0.82,
            d = tall ? half / (a * Math.tan((21 * Math.PI) / 180)) / pull : wideDist,
            t = ((tall ? steep[0] : steep[1]) * Math.PI) / 180,
            // The buttons stand on the right of a wide screen, so the table moves over.
            look = new Vector3(tall ? 0 : 1.1, 0, lookZ[tall ? 0 : 1]);
        const shot = {
            look,
            pos: new Vector3(look.x, Math.sin(t) * d, look.z + Math.cos(t) * d),
            fov: 42
        };
        void ctx.rig.setHome(shot, 1);
        if (first) ctx.rig.snap(shot);
    };
}

export interface HudSkin {
    css: string;
}
const HUD = `.hd{position:absolute;inset:0;pointer-events:none;-webkit-user-select:none;user-select:none}
.hd .row{position:absolute;display:flex;flex-wrap:wrap;gap:10px;justify-content:center;left:14px;right:14px;bottom:max(18px,env(safe-area-inset-bottom))}
.hd button{pointer-events:auto;cursor:pointer;font:inherit;border:0;min-height:56px;padding:6px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.05;touch-action:manipulation}
.hd button small{display:block;font-size:.58em;margin-top:4px}
.hd .row.two button{flex:1 1 0;max-width:230px}
.hd .say{width:100%;box-sizing:border-box;text-align:center}
@media (min-aspect-ratio:1/1){.hd .row{left:auto;right:26px;bottom:26px;flex-direction:column;align-items:stretch;width:190px}.hd .row.two button{flex:none;max-width:none}.hd .row.many{flex-direction:row;width:300px}}
@media (prefers-reduced-motion:no-preference){.hd button:active{transform:translate(2px,3px)}}`;

/** Buttons only: the picture itself shows the count, the turn and the lives. */
export const hud = (skin: HudSkin) => (d: Director, el: HTMLElement) => {
    el.innerHTML = `<style>${HUD}${skin.css}</style><div class="hd"></div>`;
    const root = el.querySelector(".hd")!;
    let key = "";
    const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
    const draw = () => {
        const v = d.view.value,
            me = d.me.value ?? "",
            I = v.players.find(p => p.id === me),
            mine = v.turn === me && !v.busy,
            b = (act: string, label: string, sub = "", off = false, extra = "") =>
                `<button data-act="${act}" class="${act}" ${off ? "disabled" : ""} ${extra}>${label}${
                    sub ? `<small>${sub}</small>` : ""
                }</button>`;
        let h = "";
        if (v.phase === "lobby")
            h = `<div class="row two">${b(
                "ready",
                I?.ready ? "Waiting" : "Ready",
                I?.ready ? "for the others" : ""
            )}</div>`;
        else if (v.phase === "over")
            h = `<div class="row"><div class="say">${esc(
                v.players.find(p => p.id === v.winner)?.name ?? "Nobody"
            )} wins</div></div>`;
        else if (mine && v.choosing)
            h = `<div class="row many">${b("roll", "Roll again")}${v.players
                .filter(p => p.lives && p.id !== me)
                .map(p => b("choose", esc(p.name), "goes next", false, `data-id="${esc(p.id)}"`))
                .join("")}</div>`;
        else if (I?.lives) {
            const owe = canOwe(v, me),
                risk = Math.round(bustChance(v.total) * 100);
            h = `<div class="row two${mine ? "" : " idle"}">${b(
                "roll",
                "Roll",
                risk ? `${risk}% dead` : "safe",
                !mine
            )}${b(
                "owe",
                "Owe drahn",
                owe ? "costs a life" : v.turn === me && I.lives < 2 ? "last life" : "from 10",
                !mine || !owe
            )}</div>`;
        }
        if (h !== key) root.innerHTML = key = h;
    };
    root.addEventListener("click", e => {
        const t = (e.target as HTMLElement).closest("button");
        if (!t || t.disabled) return;
        const a = t.dataset["act"];
        if (a === "ready")
            d.send({ t: "ready", ready: !d.view.value.players.find(p => p.id === d.me.value)?.ready });
        else if (a === "roll") d.send({ t: "roll" });
        else if (a === "owe") d.send({ t: "owe" });
        else if (a === "choose") d.send({ t: "choose", target: t.dataset["id"]! });
    });
    d.view.subscribe(draw);
    d.me.subscribe(draw);
    draw();
};
