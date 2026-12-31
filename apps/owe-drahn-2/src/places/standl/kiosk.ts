/** The stand, the traffic light, the taxi: all of it one material and one printed sheet. */
import {
    BoxGeometry,
    BufferAttribute,
    CatmullRomCurve3,
    Color,
    CylinderGeometry,
    ShaderMaterial,
    SphereGeometry,
    TubeGeometry,
    Vector3,
    type BufferGeometry,
    type Texture
} from "three";
import { merge, picture, put, rng, TAU } from "../kit.ts";
import { GROUND } from "./floor.ts";
import { FONT } from "./steel.ts";

/** How a part gets its light. Up to 1: it shines by itself, with the current of the stand. */
export const LIT = {
    no: 0,
    sign: 1,
    /** The broken tube behind the S. */ bad: 1.5,
    /** Hot metal: it takes its time to cool down. */ rod: 2,
    blink: 3,
    red: 4,
    amber: 5,
    green: 6,
    /** Not on our fuse. */ own: 7,
    /** The same, but to be read. */ read: 8
};
/** Places on the printed sheet: x, y, width, height of 1024. */
const SHEET = {
    white: [1004, 1004, 12, 12],
    sign: [0, 0, 1024, 136],
    menu: [0, 144, 420, 440],
    front: [0, 592, 1024, 212],
    note: [430, 144, 270, 180],
    can: [710, 144, 150, 170],
    bin: [870, 144, 150, 200],
    tiles: [430, 334, 300, 140],
    taxi: [430, 484, 200, 70],
    roof: [0, 812, 600, 200],
    dash: [640, 484, 380, 100]
} satisfies Record<string, [number, number, number, number]>;

/** From where to where the box with the dead tube goes, 0..1. The width of the letters decides. */
let dead: [number, number] = [0.58, 0.66];

function sheet(): Texture {
    return picture(1024, 1024, g => {
        const at = (k: keyof typeof SHEET, fn: (w: number, h: number) => void) => {
                const [x, y, w, h] = SHEET[k];
                g.save();
                g.beginPath();
                g.rect(x, y, w, h);
                g.clip();
                g.translate(x, y);
                fn(w, h);
                g.restore();
            },
            line = (x: number, h: number) => {
                g.beginPath();
                g.moveTo(x, 0);
                g.lineTo(x, h);
                g.stroke();
            },
            r = rng(77);
        g.fillStyle = "#fff";
        g.fillRect(0, 0, 1024, 1024);
        at("sign", (w, h) => {
            // Every letter is a box with a tube of its own. You see the joints, so a dark one is a dead tube.
            g.fillStyle = "#17191b";
            g.fillRect(0, 0, w, h);
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillStyle = "#a80c06";
            g.font = `400 126px ${FONT}`;
            const letters = [..."WÜRSTELSTAND"],
                wide = letters.map(c => g.measureText(c).width + 16),
                k = w / wide.reduce((a, b) => a + b);
            let x = 0;
            letters.forEach((c, i) => {
                const bw = wide[i]! * k;
                if (i === 7) dead = [x / w, (x + bw) / w];
                g.fillStyle = "#fff3d4";
                g.beginPath();
                g.roundRect(x + 3, 5, bw - 6, h - 10, 9);
                g.fill();
                g.fillStyle = "#a80c06";
                g.save();
                g.translate(x + bw / 2, h / 2 + 8);
                g.scale(k, 0.92);
                g.fillText(c, 0, 0);
                g.restore();
                x += bw;
            });
            g.fillStyle = "rgba(60,40,20,.5)";
            for (let i = 0; i < 40; i++) g.fillRect(r() * w, h - 9 - r() * r() * 18, 2 + r() * 3, 2);
        });
        at("menu", (w, h) => {
            g.fillStyle = "#fdf6e0";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#c4160f";
            g.fillRect(0, 0, w, 54);
            g.fillStyle = "#fff3d4";
            g.textBaseline = "middle";
            g.textAlign = "center";
            g.font = `400 40px ${FONT}`;
            g.fillText("HEISS & FETTIG", w / 2, 30);
            const rows: [string, string][] = [
                ["KÄSEKR INER", "4,90"],
                ["BURENWURST", "4,60"],
                ["WALDVIERTLER", "4,80"],
                ["SÜSS O. SCHARF", "GEH?"],
                ["KREN, FRISCH", "0,90"],
                ["SEMMEL", "0,70"],
                ["DOSE BIER", "3,2O"],
                ["GURKERL", "AUS"]
            ];
            rows.forEach(([a, b], i) => {
                const y = 80 + i * 45;
                g.fillStyle = "rgba(40,30,20,.22)";
                g.fillRect(8, y + 20, w - 16, 3);
                g.fillStyle = i === 7 ? "#c4160f" : "#17181a";
                // Letters one by one: they are pushed in by hand, so they never sit straight.
                g.font = "900 35px 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif";
                const put = (s: string, x: number, dir: 1 | -1) => {
                    const cs = dir > 0 ? [...s] : [...s].reverse();
                    for (const c of cs) {
                        const cw = c === " " ? 15 : g.measureText(c).width * 0.84 + 1.5;
                        g.save();
                        g.translate(x + (dir * cw) / 2, y + (r() - 0.5) * 3);
                        g.rotate((r() - 0.5) * 0.07);
                        g.scale(0.84, 1);
                        g.fillText(c, 0, 0);
                        g.restore();
                        x += dir * cw;
                    }
                };
                put(a, 14, 1);
                put(b, w - 12, -1);
            });
            // Here it is, the A. Nobody bends down for it.
            g.save();
            g.translate(182, h - 9);
            g.rotate(1.75);
            g.fillStyle = "#17181a";
            g.fillText("A", 0, 0);
            g.restore();
        });
        at("front", (w, h) => {
            g.fillStyle = "#d9d2bd";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#b3150f";
            g.fillRect(0, 40, w, 92);
            g.fillStyle = "#fff3d4";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = `400 66px ${FONT}`;
            g.fillText("SEIT IMMER   ·   BIS ZUM SCHLUSS", w / 2, 90, w - 60);
            g.fillStyle = "rgba(30,20,10,.18)";
            for (let i = 0; i < 260; i++) {
                const x = r() * w,
                    l = r() * r() * 90;
                g.fillRect(x, h - l, 2 + r() * 4, l);
            }
            g.strokeStyle = "rgba(20,14,8,.4)";
            g.lineWidth = 2;
            for (let x = 0; x <= w; x += w / 8) line(x, h);
        });
        at("note", (w, h) => {
            g.fillStyle = "#c29a63";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "rgba(90,60,30,.25)";
            for (let x = 0; x < w; x += 7) g.fillRect(x, 0, 2, h);
            g.fillStyle = "#15110d";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = "700 74px 'Marker Felt', 'Comic Sans MS', cursive";
            g.save();
            g.rotate(-0.03);
            g.fillText("Bin glei", w / 2, 56, w - 24);
            g.fillText("wieder do", w / 2 + 4, 128, w - 20);
            g.restore();
        });
        at("can", (w, h) => {
            g.fillStyle = "#d8b13c";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#8f130d";
            g.fillRect(0, 34, w, 96);
            g.fillStyle = "#fff3d4";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = `400 46px ${FONT}`;
            for (const x of [w * 0.25, w * 0.75]) g.fillText("BLECH", x, 84, w * 0.46);
        });
        at("bin", (w, h) => {
            g.fillStyle = "#e0701a";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#17120d";
            g.fillRect(18, 16, w - 36, 34);
            g.fillStyle = "#fff";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = "900 30px Arial, sans-serif";
            g.fillText("GIB MA", w / 2, 92, w - 20);
            g.fillText("DEN REST", w / 2, 126, w - 14);
        });
        at("tiles", (w, h) => {
            g.fillStyle = "#e9ece6";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#a9b0ac";
            for (let x = 0; x < w; x += 25) g.fillRect(x, 0, 2, h);
            for (let y = 0; y < h; y += 23) g.fillRect(0, y, w, 2);
        });
        at("taxi", (w, h) => {
            g.fillStyle = "#ffd23a";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#17120d";
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.font = "900 60px Arial, sans-serif";
            g.fillText("TAXI", w / 2, h / 2 + 3);
        });
        at("roof", (w, h) => {
            g.fillStyle = "#4a5054";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#3a4044";
            for (let x = 0; x < w; x += 30) g.fillRect(x, 0, 4, h);
            // A little snow that the warm roof has not eaten yet.
            g.fillStyle = "rgba(214,224,232,.8)";
            for (let i = 0; i < 90; i++) {
                const y = r() ** 2 * h * 0.8,
                    x = r() * w;
                g.beginPath();
                g.ellipse(x, y, 8 + r() * 26, 3 + r() * 9, r() * 0.4, 0, TAU);
                g.fill();
            }
        });
    });
}

type Cell = keyof typeof SHEET;
/** Give a part its colour, its shine, its own light and its bit of the sheet, ready to merge. */
export function part(
    g: BufferGeometry,
    o: {
        c?: string;
        gloss?: number;
        lit?: number;
        cell?: Cell;
        /** Colour per vertex instead. */ by?: (p: Vector3, out: Color) => void;
    } = {}
) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.getAttribute("position").count,
        p = g.getAttribute("position"),
        uv = g.getAttribute("uv"),
        col = new Float32Array(n * 3),
        m = new Float32Array(n * 2),
        c = new Color(o.c ?? "#ffffff"),
        v = new Vector3(),
        [x, y, w, h] = SHEET[o.cell ?? "white"];
    for (let i = 0; i < n; i++) {
        if (o.by) o.by(v.fromBufferAttribute(p, i), c);
        col.set([c.r, c.g, c.b], i * 3);
        m.set([o.gloss ?? 0.2, o.lit ?? 0], i * 2);
        uv.setXY(
            i,
            (x + 1 + uv.getX(i) * (w - 2)) / 1024,
            1 - (y + 1 + (1 - uv.getY(i)) * (h - 2)) / 1024
        );
    }
    g.setAttribute("color", new BufferAttribute(col, 3));
    g.setAttribute("m", new BufferAttribute(m, 2));
    return g;
}
export const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0
) => put(new BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
/** Only the side that looks at us carries the print. */
const plate = (w: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const keep = new BoxGeometry(w, h, 0.02).toNonIndexed();
    // Front face of a box: vertices 24..29.
    for (const k of ["position", "normal", "uv"]) {
        const a = keep.getAttribute(k),
            s = a.itemSize;
        keep.setAttribute(k, new BufferAttribute((a.array as Float32Array).slice(24 * s, 30 * s), s));
    }
    return put(keep, x, y, z, rx, ry);
};

/** A sausage from a to b with a belly. Ends are tied, the skin is browned and cut where it lay on the grill. */
export function sausage(
    a: Vector3,
    b: Vector3,
    r: number,
    sag: Vector3,
    skin: [string, string],
    n = 28,
    around = 12
) {
    const mid = a.clone().lerp(b, 0.5).add(sag),
        curve = new CatmullRomCurve3([
            a,
            a.clone().lerp(mid, 0.55).add(sag.clone().multiplyScalar(0.2)),
            mid,
            b.clone().lerp(mid, 0.55).add(sag.clone().multiplyScalar(0.2)),
            b
        ]),
        g = new TubeGeometry(curve, n, r, around, false),
        p = g.getAttribute("position"),
        q = new Vector3(),
        c = new Vector3(),
        col = new Float32Array(p.count * 3),
        k0 = new Color(skin[0]),
        k1 = new Color(skin[1]),
        k = new Color();
    for (let i = 0; i <= n; i++) {
        const t = i / n,
            e = Math.min(t, 1 - t) * n * 0.5,
            // Rounded, then a knot of skin.
            w =
                i === 0 || i === n
                    ? 0.16
                    : Math.min(1, Math.sqrt(1 - (1 - Math.min(1, e * 0.62)) ** 2) + 0.12);
        curve.getPointAt(t, c);
        for (let j = 0; j <= around; j++) {
            const id = i * (around + 1) + j;
            q.fromBufferAttribute(p, id).sub(c);
            const up = q.y / r;
            q.multiplyScalar(w).add(c);
            p.setXYZ(id, q.x, q.y, q.z);
            const cut = up > 0.1 && i % 5 === 2 && i > 2 && i < n - 2 ? 0.3 : 1;
            k.copy(k0)
                .lerp(k1, Math.max(0, up) * 0.5 + 0.25 * Math.sin(i * 2.1 + j))
                .multiplyScalar(cut);
            col.set([k.r, k.g, k.b], id * 3);
        }
    }
    g.computeVertexNormals();
    g.setAttribute("tone", new BufferAttribute(col, 3));
    g.userData["curve"] = curve;
    return g;
}
/** Keeps the colours that `sausage` painted. */
function browned(g: BufferGeometry, gloss = 1, lit = 0) {
    const f = g.toNonIndexed(),
        tone = f.getAttribute("tone"),
        out = part(f, { gloss, lit });
    out.setAttribute("color", tone);
    out.deleteAttribute("tone");
    return out;
}

export interface Current {
    power: { value: number };
    /** The tube behind the S. */ bad: { value: number };
    rods: { value: number };
    lamp: { value: Vector3 };
    blink: { value: number };
    /** The light of the whole street. */ city: { value: number };
    /** Where the stand stands: x, front, size. */ stand: { value: Vector3 };
}
export function material(u: Current) {
    return new ShaderMaterial({
        uniforms: {
            map: { value: sheet() },
            uPower: u.power,
            uBad: u.bad,
            uRods: u.rods,
            uLamp: u.lamp,
            uBlink: u.blink,
            uCity: u.city,
            uStand: u.stand
        },
        vertexShader: `attribute vec3 color;attribute vec2 m;varying vec3 w,n,c;varying vec2 k,v;
void main(){v=uv;c=color;k=m;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;n=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*q;}`,
        fragmentShader: `varying vec3 w,n,c;varying vec2 k,v;uniform sampler2D map;uniform float uPower,uBad,uRods,uBlink,uCity;uniform vec3 uLamp,uStand;
void main(){
 // Its own lamps are counted from the stand, wherever that is.
 vec3 at=vec3((w.x-uStand.x)/uStand.z,(w.y+2.7)/uStand.z-2.7,(w.z-uStand.y)/uStand.z-8.2);
 vec3 a=c*texture2D(map,v).rgb,N=normalize(n),V=normalize(cameraPosition-w);float g=k.x,e=k.y;
 // The night: cold from above, a street lamp from the right.
 vec3 l=vec3(.050,.075,.115)*(.55+.45*N.y)*2.2;vec3 S=normalize(vec3(.55,.62,.56));
 l+=vec3(.13,.19,.27)*max(0.,dot(N,S));l*=uCity;
 // Lamps under the awning, over the table.
 vec3 A=vec3(clamp(at.x,-3.,3.),8.,-2.5)-at;float da=dot(A,A);A/=sqrt(da);
 float front=smoothstep(-12.6,-8.6,at.z)*step(abs(at.x),7.);
 l+=vec3(1.,.72,.42)*uPower*front*max(0.,dot(N,A))*62./(20.+da);
 vec3 s=vec3(1.,.75,.45)*uPower*front*pow(max(0.,dot(N,normalize(A+V))),mix(10.,90.,g))*g*.8;
 // Fluorescent tube inside, along the whole window.
 if(at.y<1.7&&at.z>-12.4&&abs(at.x)<5.){vec3 T=vec3(clamp(at.x,-4.,4.),1.55,-10.1)-at;float dt=dot(T,T);T/=sqrt(dt);
  l+=vec3(1.,.93,.76)*uPower*(max(0.,dot(N,T))*.85+.15)*5.2/(1.1+dt);
  s+=vec3(1.,.95,.82)*uPower*pow(max(0.,dot(N,normalize(T+V))),mix(12.,120.,g))*g*1.6;
  l+=vec3(1.,.28,.05)*uRods*.9*max(0.,dot(N,normalize(vec3(clamp(at.x,-3.4,3.4),1.25,-7.9)-at)))/(.4+dot(at.yz-vec2(1.25,-7.9),at.yz-vec2(1.25,-7.9)));}
 vec3 o=a*l+s*mix(vec3(1.),a,.4);
 if(e>7.5)o=a*1.15;
 else if(e>6.5)o=a*2.6;
 else if(e>5.5)o=a*(.10*uCity+3.4*uLamp.z);else if(e>4.5)o=a*(.10*uCity+3.4*uLamp.y);else if(e>3.5)o=a*(.06*uCity+1.25*uLamp.x);
 else if(e>2.5)o=a*(.2+4.*uBlink);
 else if(e>1.8)o=a*.12+mix(vec3(.8,.03,.002),vec3(1.,.20,.022),uRods)*uRods*uRods*1.9;
 else if(e>1.2)o=o*.35+a*uPower*uBad*.95;
 else o+=a*e*uPower*.95;
 gl_FragColor=vec4(o,1.);}`
    });
}

export function stand() {
    const all: BufferGeometry[] = [],
        add = (g: BufferGeometry, o?: Parameters<typeof part>[1]) => void all.push(part(g, o)),
        cyl = (r1: number, r2: number, h: number, x: number, y: number, z: number, n = 16) =>
            put(new CylinderGeometry(r1, r2, h, n), x, y, z),
        V = (x: number, y: number, z: number) => new Vector3(x, y, z),
        r = rng(3),
        X = -0.3,
        steel = { c: "#9aa2a6", gloss: 0.9 },
        cream = { c: "#d9d2bd", gloss: 0.4 };
    // ---- the box ----
    add(box(9.4, 1.95, 3.3, X, GROUND + 0.975, -10.66), cream);
    add(plate(9.4, 1.95, X, GROUND + 0.975, -8.99), { cell: "front", gloss: 0.4 });
    add(box(9.6, 0.13, 1.0, X, -0.7, -8.7), steel);
    add(box(9.6, 0.07, 0.06, X, -0.78, -8.2), { c: "#d5dcdf", gloss: 1 });
    add(box(9.2, 0.06, 3, X, -0.72, -10.7), steel);
    for (const s of [-1, 1]) {
        add(box(0.16, 2.4, 3.3, X + s * 4.62, 0.45, -10.66), cream);
        add(box(0.24, 2.4, 0.16, X + s * 4.62, 0.45, -9.02), steel);
    }
    add(plate(9.1, 2.3, X, 0.45, -12.2), { cell: "tiles", gloss: 0.6 });
    add(box(9.4, 2.4, 0.1, X, 0.45, -12.3), cream);
    add(box(9.9, 0.3, 3.7, X, 1.78, -10.75), { c: "#8f9699", gloss: 0.5 });
    {
        const g = plate(9.9, 3.7, X, 1.945, -10.75, -Math.PI / 2);
        add(g, { cell: "roof", gloss: 0.3 });
    }
    // Vents and the pipe that makes the whole street hungry.
    add(cyl(0.3, 0.3, 1.1, X + 3.2, 2.4, -11.6), steel);
    add(cyl(0.46, 0.4, 0.16, X + 3.2, 3.02, -11.6), steel);
    add(box(1.4, 0.45, 0.9, X - 3.1, 2.15, -11.6), { c: "#767d80", gloss: 0.5 });
    // ---- the awning, striped, a bit saggy ----
    const strips = 11,
        aw = 9.5 / strips;
    for (let i = 0; i < strips; i++) {
        const c = i % 2 ? "#f3ead2" : "#b3150f",
            x = X - 4.75 + (i + 0.5) * aw;
        add(box(aw, 0.03, 1.02, x, 1.7, -8.5, 0.46), { c, gloss: 0.15 });
        // The valance, with round tongues.
        add(box(aw, 0.16, 0.03, x, 1.4, -8.03), { c, gloss: 0.1 });
        add(
            put(
                new CylinderGeometry(aw / 2, aw / 2, 0.03, 12, 1, false, -Math.PI / 2, Math.PI),
                x,
                1.33,
                -8.03,
                Math.PI / 2,
                0,
                0,
                undefined,
                1,
                1,
                0.42
            ),
            { c, gloss: 0.1 }
        );
    }
    // ---- heating rods under it ----
    for (const s of [-1, 1]) {
        add(box(3.1, 0.2, 0.1, X + s * 2.4, 1.0, -7.98), steel);
        add(
            put(new CylinderGeometry(0.045, 0.045, 2.9, 8), X + s * 2.4, 1.0, -7.9, 0, 0, Math.PI / 2),
            { c: "#5a2a18", lit: LIT.rod }
        );
    }
    // ---- the sign ----
    add(box(8.7, 1.22, 0.34, X + 0.1, 2.66, -9.1), { c: "#3b4044", gloss: 0.5 });
    {
        // Cut in three, so that the S can fail on its own.
        const cuts = [0, ...dead, 1];
        for (let i = 0; i < 3; i++) {
            const a = cuts[i]!,
                w = cuts[i + 1]! - a,
                g = plate(w * 8.5, 1.06, X + 0.1 - 4.25 + (a + w / 2) * 8.5, 2.66, -8.91),
                uv = g.getAttribute("uv");
            for (let j = 0; j < uv.count; j++) uv.setX(j, a + uv.getX(j) * w);
            add(g, { cell: "sign", lit: i === 1 ? LIT.bad : LIT.sign, gloss: 0.5 });
        }
    }
    // ---- the giant sausage on the roof, and the fork somebody stuck into it in 1974 ----
    const big = sausage(
        V(X - 2.9, 3.84, -9.3),
        V(X + 2.5, 3.84, -9.3),
        0.5,
        V(0, -0.27, 0),
        ["#7c1f0c", "#b8431c"],
        40,
        16
    );
    all.push(browned(big, 1, 0.32));
    {
        const pts: Vector3[] = [];
        // On the side we look at, a little above the belly.
        for (let i = 0; i <= 26; i++) {
            const c = (big.userData["curve"] as CatmullRomCurve3).getPointAt(0.1 + (0.8 * i) / 26),
                f = 0.72 + (i % 2 ? 0.5 : -0.5);
            pts.push(c.add(V(0, Math.cos(f) * 0.53, Math.sin(f) * 0.53)));
        }
        add(new TubeGeometry(new CatmullRomCurve3(pts), 90, 0.095, 7), {
            c: "#f2b417",
            gloss: 1,
            lit: 0.45
        });
    }
    for (const x of [-1.8, 1.4]) add(cyl(0.06, 0.06, 1.3, X + x, 2.9, -9.6, 8), steel);
    {
        const fork = [
            box(0.2, 1.9, 0.07, 0, 1.55, 0),
            box(0.62, 0.3, 0.07, 0, 0.55, 0),
            ...[-0.25, 0, 0.25].map(x => box(0.11, 0.75, 0.07, x, 0.12, 0))
        ];
        for (const g of fork)
            add(put(g, X + 2.6, 3.72, -9.0, 0.15, 0, -0.85), { c: "#f4efe2", gloss: 0.7, lit: 0.3 });
    }
    // ---- what there is to eat ----
    // Griddle: nine sausages side by side, all of them have been here for a while.
    add(box(3.3, 0.14, 1.7, X - 2.75, -0.6, -10.0), { c: "#1c1b1b", gloss: 0.8 });
    add(box(3.3, 0.05, 0.05, X - 2.75, -0.58, -9.12), { c: "#5a2a18", lit: LIT.rod });
    const skins: [string, string][] = [
        ["#7d2f16", "#c2622c"],
        ["#8f3c1a", "#d57a3a"],
        ["#5a1d10", "#94401e"]
    ];
    for (let i = 0; i < 9; i++) {
        const x = X - 4.15 + i * 0.35,
            tilt = (r() - 0.5) * 0.14;
        all.push(
            browned(
                sausage(
                    V(x - tilt, -0.38, -9.4 + r() * 0.12),
                    V(x + tilt, -0.38, -10.7 - r() * 0.12),
                    0.145,
                    V((r() - 0.5) * 0.12, 0, 0),
                    skins[i % 4 === 3 ? 2 : i % 2]!,
                    18,
                    8
                )
            )
        );
    }
    // The kettle, right in the middle where everybody sees it breathe.
    add(put(new CylinderGeometry(0.82, 0.78, 0.62, 28, 1, true), X + 0.3, -0.4, -9.95), {
        c: "#c3cbce",
        gloss: 1
    });
    add(put(new CylinderGeometry(0.88, 0.88, 0.06, 28, 1, true), X + 0.3, -0.08, -9.95), {
        c: "#eef2f3",
        gloss: 1
    });
    add(cyl(0.79, 0.79, 0.02, X + 0.3, -0.16, -9.95, 28), { c: "#6b4a2a", gloss: 1 });
    for (let i = 0; i < 5; i++) {
        const a = 0.5 + i * 0.12,
            z = -9.95 + (i - 2) * 0.25,
            w = 0.62 - Math.abs(i - 2) * 0.13;
        all.push(
            browned(
                sausage(
                    V(X + 0.3 - w, -0.12, z),
                    V(X + 0.3 + w, -0.12, z + a * 0.1),
                    0.1,
                    V(0, 0, 0.06),
                    ["#b4552f", "#e59a63"],
                    12,
                    7
                )
            )
        );
    }
    // Semmeln, stacked. Five petals each.
    const roll = (x: number, y: number, z: number, k = 1) => {
        const g = new SphereGeometry(0.32 * k, 20, 9),
            p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
            const a = Math.atan2(p.getZ(i), p.getX(i)) + p.getY(i) * 2.2,
                f = 1 - 0.13 * (1 - Math.abs(Math.sin(a * 2.5))) ** 2;
            p.setXYZ(i, p.getX(i) * f, p.getY(i) * 0.66 * (p.getY(i) > 0 ? f : 1), p.getZ(i) * f);
        }
        g.computeVertexNormals();
        add(put(g, x, y, z, 0, r() * 6, 0), {
            gloss: 0.35,
            by: (q, c) =>
                c
                    .set("#8a4413")
                    .lerp(
                        new Color("#e0a04c"),
                        Math.min(
                            1,
                            Math.max(
                                0,
                                0.75 - Math.abs(Math.sin(Math.atan2(q.z - z, q.x - x) * 2.5)) * 0.35
                            )
                        )
                    )
        });
    };
    add(box(1.7, 0.1, 1.2, X + 2.1, -0.62, -9.9), { c: "#6b4a2a", gloss: 0.2 });
    for (const [x, y, z] of [
        [1.6, -0.4, -9.6],
        [2.2, -0.4, -9.55],
        [2.75, -0.4, -9.65],
        [1.7, -0.4, -10.2],
        [2.35, -0.4, -10.2],
        [1.95, -0.08, -9.85],
        [2.5, -0.06, -9.9]
    ] as const)
        roll(X + x, y, z);
    // On the ledge: pumps for mustard and ketchup, napkins, cans, a note.
    for (const [x, c] of [
        [-4.2, "#e8a90f"],
        [-3.65, "#e8a90f"],
        [-3.1, "#b3150f"]
    ] as const) {
        add(cyl(0.2, 0.22, 0.62, X + x, -0.33, -8.55), { c, gloss: 0.8 });
        add(cyl(0.05, 0.05, 0.26, X + x, 0.1, -8.55, 8), { c: "#e9e6dc", gloss: 0.6 });
        add(box(0.09, 0.07, 0.34, X + x, 0.22, -8.42), { c: "#e9e6dc", gloss: 0.6 });
    }
    for (const [x, z] of [
        [-1.5, -8.55],
        [-1.12, -8.42],
        [-1.32, -8.75]
    ] as const) {
        add(put(new CylinderGeometry(0.17, 0.17, 0.5, 16, 1, true), X + x, -0.39, z, 0, r() * 6, 0), {
            cell: "can",
            gloss: 0.9
        });
        add(cyl(0.15, 0.17, 0.04, X + x, -0.12, z), { c: "#d5dcdf", gloss: 1 });
    }
    add(plate(1.05, 0.72, X + 0.35, -0.3, -8.36, -0.25), { cell: "note", gloss: 0.05 });
    // ---- the menu, lit from behind ----
    add(box(2.0, 2.1, 0.2, X + 3.62, 0.36, -8.95), { c: "#33383b", gloss: 0.5 });
    add(plate(1.86, 1.95, X + 3.62, 0.36, -8.83), { cell: "menu", lit: 0.72, gloss: 0.4 });
    return all;
}

/** Works the whole night. Nobody comes. */
export function trafficLight(x: number, z: number) {
    const all: BufferGeometry[] = [],
        add = (g: BufferGeometry, o?: Parameters<typeof part>[1]) => void all.push(part(g, o));
    add(put(new CylinderGeometry(0.1, 0.12, 6, 10), x, GROUND + 3, z), { c: "#7f888c", gloss: 0.6 });
    add(put(new CylinderGeometry(0.2, 0.24, 0.5, 10), x, GROUND + 0.25, z), {
        c: "#5b6266",
        gloss: 0.3
    });
    add(box(0.86, 2.3, 0.4, x, 1.6, z + 0.24), { c: "#14181a", gloss: 0.5 });
    const lamps: [number, number, string][] = [
        [2.32, LIT.red, "#ff1206"],
        [1.6, LIT.amber, "#ff9a0a"],
        [0.88, LIT.green, "#16e06a"]
    ];
    for (const [y, lit, c] of lamps) {
        add(put(new CylinderGeometry(0.27, 0.27, 0.05, 20), x, y, z + 0.46, Math.PI / 2 - 0.12), {
            c,
            lit
        });
        add(
            put(
                new CylinderGeometry(0.33, 0.33, 0.34, 16, 1, true, Math.PI * 0.5, Math.PI),
                x,
                y + 0.02,
                z + 0.58,
                Math.PI / 2
            ),
            { c: "#0d1011", gloss: 0.3 }
        );
        add(
            put(
                new CylinderGeometry(0.33, 0.33, 0.34, 16, 1, true, Math.PI * 0.5, Math.PI).scale(
                    -1,
                    1,
                    1
                ),
                x,
                y + 0.02,
                z + 0.58,
                Math.PI / 2
            ),
            { c: "#0d1011", gloss: 0.3 }
        );
    }
    return all;
}

/** What only the computer sees: a bin with an opinion, empty crates, another table that has been left. */
export function square() {
    const all: BufferGeometry[] = [],
        add = (g: BufferGeometry, o?: Parameters<typeof part>[1]) => void all.push(part(g, o)),
        cyl = (r1: number, r2: number, h: number, x: number, y: number, z: number, n = 20) =>
            put(new CylinderGeometry(r1, r2, h, n), x, y, z);
    // The bin hangs on its own post.
    add(cyl(0.07, 0.07, 2.6, 8.6, GROUND + 1.3, -9.6, 8), { c: "#6d7579", gloss: 0.5 });
    add(put(new CylinderGeometry(0.62, 0.55, 1.5, 20, 1, false), 8.6, GROUND + 1.55, -9.0), {
        c: "#d8651a",
        gloss: 0.4
    });
    add(plate(0.95, 1.25, 8.6, GROUND + 1.55, -8.4), { cell: "bin", gloss: 0.3 });
    // Table two. Left in a hurry.
    add(cyl(1.7, 1.7, 0.1, -9.6, -0.6, -6.6, 40), { c: "#8e979b", gloss: 0.9 });
    add(cyl(0.12, 0.12, 2.1, -9.6, GROUND + 1.05, -6.6, 10), { c: "#7f888c", gloss: 0.8 });
    add(cyl(0.95, 1.05, 0.1, -9.6, GROUND + 0.06, -6.6, 30), { c: "#5b6266", gloss: 0.6 });
    add(
        put(
            new CylinderGeometry(0.17, 0.17, 0.5, 16, 1, true),
            -10.1,
            -0.38,
            -6.1,
            Math.PI / 2,
            0,
            0.7
        ),
        { cell: "can", gloss: 0.9 }
    );
    add(put(new CylinderGeometry(0.5, 0.42, 0.06, 20), -9.1, -0.52, -6.8), {
        c: "#e8e2d2",
        gloss: 0.1
    });
    // Crates against the wall of the stand.
    for (const [x, y, c] of [
        [-6.1, 0, "#b3150f"],
        [-6.1, 1, "#d9a012"],
        [-7.5, 0, "#1f5a3a"]
    ] as const)
        for (let i = 0; i < 4; i++)
            add(box(1.3, 0.17, 0.95, x, GROUND + 0.12 + y * 0.95 + i * 0.22, -10.4), { c, gloss: 0.4 });
    return all;
}

/** Drives along +Z in its own space. */
export function taxi() {
    const all: BufferGeometry[] = [],
        add = (g: BufferGeometry, o?: Parameters<typeof part>[1]) => void all.push(part(g, o)),
        paint = { c: "#d8d2c0", gloss: 1 },
        glass = { c: "#0a0f14", gloss: 1 };
    add(box(2.1, 0.62, 4.9, 0, 0.72, 0), paint);
    add(box(1.98, 0.3, 4.6, 0, 1.12, -0.05), paint);
    const cabin = new BoxGeometry(1.8, 0.62, 2.7),
        p = cabin.getAttribute("position");
    for (let i = 0; i < p.count; i++)
        if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.82, p.getY(i), p.getZ(i) * 0.72);
    cabin.computeVertexNormals();
    add(put(cabin, 0, 1.55, -0.35), glass);
    add(box(1.4, 0.05, 1.8, 0, 1.87, -0.35), paint);
    for (const s of [-1, 1]) {
        for (const z of [1.5, -1.5])
            add(put(new CylinderGeometry(0.4, 0.4, 0.24, 16), s * 0.98, 0.4, z, 0, 0, Math.PI / 2), {
                c: "#08090a",
                gloss: 0.3
            });
        add(box(0.5, 0.2, 0.06, s * 0.72, 0.92, 2.46), { c: "#fff2d6", lit: LIT.own });
        add(box(0.42, 0.18, 0.06, s * 0.76, 0.98, -2.46), { c: "#c01208", lit: LIT.own });
    }
    // It wants to turn left, and it means it.
    add(box(0.14, 0.2, 0.3, 1.03, 0.92, 2.34), { c: "#ff8a0a", lit: LIT.blink });
    add(box(0.14, 0.2, 0.3, 1.03, 0.98, -2.34), { c: "#ff8a0a", lit: LIT.blink });
    for (const ry of [0, Math.PI]) {
        const g = plate(1.5, 0.54, 0, 0, 0.14);
        add(put(g, 0, 2.17, -0.3, 0, ry, 0), { cell: "taxi", lit: LIT.read });
    }
    add(box(1.54, 0.58, 0.24, 0, 2.17, -0.3), { c: "#17120d", gloss: 0.5 });
    return merge(all);
}
