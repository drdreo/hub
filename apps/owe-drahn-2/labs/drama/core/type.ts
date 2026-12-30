import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    DoubleSide,
    Group,
    LinearFilter,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    ShaderMaterial,
    SRGBColorSpace,
    type Scene
} from "three";

/** Ink printed flat on something. `set` redraws it. */
export function decal(o: {
    w: number;
    h: number;
    px?: number;
    draw: (g: CanvasRenderingContext2D, w: number, h: number, text: string) => void;
    lit?: boolean;
}) {
    const px = o.px ?? 128,
        c = Object.assign(document.createElement("canvas"), { width: o.w * px, height: o.h * px }),
        g = c.getContext("2d")!,
        map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });
    const mesh = new Mesh(new PlaneGeometry(o.w, o.h).rotateX(-Math.PI / 2), mat);
    let shown: string | null = null;
    return {
        mesh,
        mat,
        set(text: string) {
            if (text === shown) return;
            shown = text;
            g.clearRect(0, 0, c.width, c.height);
            o.draw(g, c.width, c.height, text);
            map.needsUpdate = true;
        }
    };
}

interface Cut {
    geo: BufferGeometry;
    map: CanvasTexture;
    w: number;
}
const PX = 200,
    CAP = 150,
    PAD = 26,
    LAYERS = 12;

/** Fat extruded letters without font files: the glyph is cut out of a canvas and stacked into a block. */
export class Letters {
    private cuts = new Map<string, Cut>();
    constructor(private font: string) {}
    private cut(ch: string): Cut {
        let k = this.cuts.get(ch);
        if (k) return k;
        const c = document.createElement("canvas"),
            g = c.getContext("2d")!,
            font = `${PX}px ${this.font}`;
        g.font = font;
        const w = Math.ceil(g.measureText(ch).width);
        c.width = w + PAD * 2;
        c.height = CAP * 1.62;
        g.font = font;
        g.textBaseline = "alphabetic";
        g.lineJoin = "round";
        // Red: the face. Green: face plus outline.
        g.globalCompositeOperation = "lighter";
        g.strokeStyle = g.fillStyle = "#0f0";
        g.lineWidth = 22;
        g.strokeText(ch, PAD, c.height - PAD - 6);
        g.fillText(ch, PAD, c.height - PAD - 6);
        g.fillStyle = "#f00";
        g.fillText(ch, PAD, c.height - PAD - 6);
        const map = new CanvasTexture(c);
        map.minFilter = LinearFilter;
        map.generateMipmaps = false;
        const W = c.width / CAP,
            H = c.height / CAP,
            y0 = -(PAD + 6) / CAP,
            pos: number[] = [],
            uv: number[] = [],
            layer: number[] = [],
            idx: number[] = [];
        for (let i = 0; i < LAYERS; i++) {
            const z = -(LAYERS - 1 - i) / (LAYERS - 1),
                o = i * 4;
            for (const [x, y] of [
                [-W / 2, 0],
                [W / 2, 0],
                [W / 2, H],
                [-W / 2, H]
            ] as const) {
                pos.push(x, y + y0, z);
                uv.push(x / W + 0.5, y / H);
                layer.push(1 + z);
            }
            idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
        }
        const geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
        geo.setAttribute("layer", new BufferAttribute(new Float32Array(layer), 1));
        geo.setIndex(idx);
        this.cuts.set(ch, (k = { geo, map, w: w / CAP }));
        return k;
    }
    word(
        scene: Scene,
        text: string,
        o: { size: number; face: string; face2?: string; line: string; side: string; depth?: number }
    ) {
        return new Word(
            scene,
            [...text].map(ch => ({ ch, cut: this.cut(ch) })),
            o
        );
    }
}
export class Word {
    readonly group = new Group();
    /** One per letter, origin at the foot of the letter. */
    readonly glyphs: { mesh: Mesh<BufferGeometry, ShaderMaterial>; x: number }[] = [];
    /** Width at scale 1. */ readonly width: number;
    constructor(
        scene: Scene,
        cuts: { ch: string; cut: Cut }[],
        o: { size: number; face: string; face2?: string; line: string; side: string; depth?: number }
    ) {
        let x = 0;
        const gap = 0.06 * o.size;
        for (const { cut } of cuts) x += cut.w * o.size + gap;
        this.width = x - gap;
        x = -this.width / 2;
        for (const { ch, cut } of cuts) {
            const w = cut.w * o.size;
            if (ch !== " ") {
                const mat = new ShaderMaterial({
                    side: DoubleSide,
                    uniforms: {
                        map: { value: cut.map },
                        face: { value: new Color(o.face) },
                        face2: { value: new Color(o.face2 ?? o.face) },
                        line: { value: new Color(o.line) },
                        side: { value: new Color(o.side) },
                        flash: { value: 0 }
                    },
                    vertexShader: `attribute float layer;varying vec2 u;varying float l;void main(){u=uv;l=layer;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
                    fragmentShader: `uniform sampler2D map;uniform vec3 face,face2,line,side;uniform float flash;varying vec2 u;varying float l;
void main(){vec2 m=texture2D(map,u).rg;if(m.g<.5)discard;
vec3 c=l>.99?mix(line,mix(face2,face,smoothstep(.15,.75,u.y)),smoothstep(.4,.6,m.r)):side*(.55+.45*l);
gl_FragColor=vec4(mix(c,vec3(1.),flash),1.);}`
                });
                const mesh = new Mesh(cut.geo, mat);
                mesh.position.x = x + w / 2;
                mesh.scale.set(o.size, o.size, o.size * (o.depth ?? 0.4));
                this.group.add(mesh);
                this.glyphs.push({ mesh, x: x + w / 2 });
            }
            x += w + gap;
        }
        scene.add(this.group);
    }
    recolor(face: Color, face2: Color, line: Color, side: Color) {
        for (const { mesh } of this.glyphs) {
            const u = mesh.material.uniforms;
            (u["face"]!.value as Color).copy(face);
            (u["face2"]!.value as Color).copy(face2);
            (u["line"]!.value as Color).copy(line);
            (u["side"]!.value as Color).copy(side);
        }
    }
    flash(k: number) {
        for (const { mesh } of this.glyphs) mesh.material.uniforms["flash"]!.value = k;
    }
    remove() {
        this.group.removeFromParent();
        for (const { mesh } of this.glyphs) mesh.material.dispose();
    }
}
