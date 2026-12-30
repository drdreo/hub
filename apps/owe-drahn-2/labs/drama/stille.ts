/** Take b, "Stille": danger takes things away until only the die is left. Turning it down gives the world back. */
import { BlendFunction, Effect } from "postprocessing";
import {
    AmbientLight,
    BoxGeometry,
    BufferAttribute,
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Fog,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    MeshStandardMaterial,
    PointLight,
    RepeatWrapping,
    RingGeometry,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    SRGBColorSpace,
    Uniform,
    Vector2,
    Vector3
} from "three";
import type { LabOpts } from "../../src/labs/lab.ts";
import type { Act, Ctx, View } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { HudState, makeHud } from "./core/hud.tsx";
import { makeProps, type Chip } from "./core/props.ts";
import { sfx } from "./core/sfx.ts";
import {
    addScreenEffect,
    back,
    clamp,
    closeUp,
    damp,
    danger,
    loadFont,
    mix,
    Show,
    smooth,
    type Beat
} from "./core/show.ts";
import { TurnDown } from "./core/turn.ts";
import { decal } from "./core/type.ts";

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z),
    WALL = new Color("#d79a2b"),
    PALE = new Color("#a39d92"),
    NIGHT = new Color("#000000"),
    SUN = new Color("#fff0d2"),
    /** Where the lamp's pool sits: between the die and the beer mat. */
    POOL = v3(0, 0, 0.82),
    NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

/** Takes the colour out, and lets it back in from one point outward. */
class Hush extends Effect {
    constructor() {
        super(
            "Hush",
            `uniform float sat,wave,green;uniform vec2 from;
void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 outputColor){
  vec3 c=inputColor.rgb;float l=dot(c,vec3(.2126,.7152,.0722));
  vec2 d=(uv-from)*vec2(aspect,1.)/max(1.,aspect);d.y*=1.45;
  float r=length(d),in_=1.-smoothstep(wave-.22,wave,r);
  float front=smoothstep(.16,.0,abs(r-wave+.11))*step(.001,wave)*(1.-smoothstep(1.,1.7,wave));
  float g=smoothstep(.02,.12,(c.g-max(c.r,c.b))/(l+.02))*green;
  float s=max(max(sat,in_),g);
  c=mix(vec3(l)*vec3(.97,.99,1.03),c,s);
  c*=1.+front*.22;
  outputColor=vec4(c,inputColor.a);
}`,
            {
                blendFunction: BlendFunction.SRC,
                uniforms: new Map<string, Uniform<unknown>>([
                    ["sat", new Uniform(1)],
                    ["wave", new Uniform(0)],
                    ["green", new Uniform(0)],
                    ["from", new Uniform(new Vector2(0.5, 0.5))]
                ])
            }
        );
    }
    set(n: string, x: number) {
        this.uniforms.get(n)!.value = x;
    }
}

function gingham() {
    const n = 256,
        c = Object.assign(document.createElement("canvas"), { width: n, height: n }),
        g = c.getContext("2d")!;
    g.fillStyle = "#f3ead8";
    g.fillRect(0, 0, n, n);
    g.fillStyle = "rgba(186,32,28,.5)";
    g.fillRect(0, 0, n / 2, n);
    g.fillRect(0, 0, n, n / 2);
    // Weave, so close-ups are not flat.
    for (let i = 0; i < n; i += 2) {
        g.fillStyle = `rgba(60,10,0,${0.03 + (i % 4) * 0.012})`;
        g.fillRect(i, 0, 1, n);
        g.fillRect(0, i, n, 1);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

export function takeStille(): LabOpts {
    const show = new Show(),
        hud = new HudState(),
        stains = new Map<Chip, Mesh>(),
        turn = new TurnDown(show, { turns: 0.75, teeth: 12, inner: 0.95, outer: 5.2 }),
        hush = new Hush();
    let ctx: Ctx,
        sun: DirectionalLight,
        sky: AmbientLight,
        lamp: SpotLight,
        pip: PointLight,
        floorMat: MeshStandardMaterial,
        dial: Group,
        dialMat: ShaderMaterial,
        bead: Mesh,
        mat: Group,
        ink: ReturnType<typeof decal>;
    const stainMat = new MeshBasicMaterial({
            color: "#6b3a22",
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
        }),
        stainGeo = new RingGeometry(0.19, 0.25, 32).rotateX(-Math.PI / 2),
        ash = new MeshStandardMaterial({ color: "#9a9a9a", roughness: 0.8 });
    const stain = (c: Chip) => {
        let m = stains.get(c);
        if (!m) {
            m = new Mesh(stainGeo, stainMat);
            m.receiveShadow = true;
            stains.set(c, m);
            ctx.stage.scene.add(m);
        }
        m.visible = true;
        m.position.set(c.home.x, 0.004, c.home.z);
    };
    const props = makeProps({ keepGone: stain });
    /** What each chip looked like before it was spent. */
    const paint = new WeakMap<Chip, Mesh["material"]>();
    const N = {
            D: 0,
            target: 0,
            dry: 0,
            wave: 0,
            count: 0,
            green: 0,
            own: false,
            lamp: 1,
            night: 0,
            dawn: 0,
            grey: 0,
            wide: 0.17
        },
        lampAt = v3(0, 0, 0),
        /** Lamp position relative to where it points. */ lampFrom = v3(0, 11, 1.2);

    const home = (ms: number) => {
        const k = N.target;
        const s = back(ctx, {
            pos: v3(0, 10.4 - k * 2.6, 12.7 - k * 4.4),
            look: v3(0, 0, 1.55 - k * 0.75),
            fov: 42 - k * 13
        });
        if (ms) return ctx.rig.setHome(s, ms);
        ctx.rig.home = s;
        void ctx.rig.release(1);
        ctx.rig.snap(s);
        return Promise.resolve();
    };
    const settleAt = (n: number) => {
        N.count = n;
        N.target = danger(n);
        // Below ten nobody should notice yet.
        if (n < 10) N.target *= 0.35;
        hud.count.value = n;
        ink.set(String(n));
    };
    const reset = (v: View) => {
        show.reset();
        turn.reset();
        for (const [c, m] of stains) {
            m.visible = !c.resting;
            c.mesh.material = paint.get(c) ?? c.mesh.material;
        }
        Object.assign(N, {
            dry: 0,
            wave: 0,
            green: 0,
            own: false,
            lamp: 1,
            night: 0,
            dawn: 0,
            grey: 0,
            wide: 0.17
        });
        lampAt.copy(POOL);
        lampFrom.set(0, 11, 1.2);
        settleAt(v.phase === "playing" ? v.total : 0);
        N.D = N.target;
        props.hop = 1;
        hud.black.value = false;
        hud.say(null);
        home(0);
    };
    const center = (p: Vector3) => {
        const s = p.clone().project(ctx.stage.camera);
        (hush.uniforms.get("from")!.value as Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    };
    /** One blink of nothing. Everything that happens to the player happens in there. */
    const cut = async (b: Beat, inside: () => void, ms = 130) => {
        hud.black.value = true;
        inside();
        await b.stop(ms);
        hud.black.value = false;
    };

    const world: Act = {
        name: "stille-world",
        async init(c) {
            ctx = c;
            show.init(c);
            await Promise.all([loadFont("Vollkorn", "500;700"), loadFont("Kalam", "700")]);
            const { scene } = c.stage,
                low = show.low;
            scene.background = WALL.clone();
            scene.fog = new Fog(WALL, 20, 60);
            sun = new DirectionalLight(SUN, 3);
            sun.position.set(-6, 10, 2);
            sun.castShadow = true;
            sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
            sun.shadow.radius = 4;
            sun.shadow.bias = -0.0004;
            sun.shadow.normalBias = 0.03;
            Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 40 });
            sky = new AmbientLight("#ffe9c8", 1.3);
            lamp = new SpotLight("#fff3dc", 0, 40, 0.17, 0.5, 0);
            lamp.castShadow = !low;
            lamp.shadow.mapSize.setScalar(1024);
            lamp.shadow.radius = 3;
            lamp.shadow.bias = -0.0004;
            pip = new PointLight("#2fe08a", 0, 4.2, 1.2);
            pip.position.set(0, 1.4, 0.5);
            scene.add(sun, sky, lamp, lamp.target, pip);

            const cloth = gingham(),
                clothMat = new MeshStandardMaterial({ map: cloth, roughness: 0.95, side: DoubleSide });
            const top = new CircleGeometry(5, 96).rotateX(-Math.PI / 2),
                uv = top.getAttribute("uv") as BufferAttribute,
                size = 0.9;
            for (let i = 0; i < uv.count; i++)
                uv.setXY(i, ((uv.getX(i) - 0.5) * 10) / size, ((uv.getY(i) - 0.5) * 10) / size);
            const table = new Mesh(top, clothMat);
            table.receiveShadow = true;
            // The cloth hangs in folds.
            const skirt = new CylinderGeometry(5, 5, 2.1, 220, 8, true),
                sp = skirt.getAttribute("position") as BufferAttribute,
                su = skirt.getAttribute("uv") as BufferAttribute;
            for (let i = 0; i < sp.count; i++) {
                const a = Math.atan2(sp.getZ(i), sp.getX(i)),
                    k = clamp((1.05 - sp.getY(i)) / 2.1),
                    r =
                        5 +
                        (0.28 * Math.sin(a * 17) + 0.12 * Math.sin(a * 7 + 1)) * k ** 0.7 +
                        0.12 * k;
                sp.setXYZ(i, Math.cos(a) * r, sp.getY(i) - 1.05, Math.sin(a) * r);
                su.setXY(i, (su.getX(i) * 10 * Math.PI) / size, (su.getY(i) * 2.1) / size);
            }
            skirt.computeVertexNormals();
            const hang = new Mesh(skirt, clothMat);
            hang.castShadow = hang.receiveShadow = true;
            floorMat = new MeshStandardMaterial({ color: WALL, roughness: 1 });
            const floor = new Mesh(new CircleGeometry(70, 48).rotateX(-Math.PI / 2), floorMat);
            floor.position.y = -2.6;
            floor.receiveShadow = true;
            scene.add(table, hang, floor);

            // The count is written on a beer mat, like every count in every inn.
            mat = new Group();
            const card = new Mesh(
                new BoxGeometry(1.5, 0.05, 1.5),
                new MeshStandardMaterial({ color: "#f4ecd9", roughness: 0.9 })
            );
            card.position.y = 0.025;
            card.castShadow = card.receiveShadow = true;
            ink = decal({
                w: 1.5,
                h: 1.5,
                px: 200,
                draw: (g, w, h, text) => {
                    g.strokeStyle = "#b0241c";
                    g.lineWidth = w * 0.03;
                    g.strokeRect(w * 0.07, h * 0.07, w * 0.86, h * 0.86);
                    g.fillStyle = "#17130f";
                    g.textAlign = "center";
                    g.textBaseline = "alphabetic";
                    g.font = `700 ${h * 0.84}px Kalam, cursive`;
                    const m = g.measureText(text);
                    g.fillText(
                        text,
                        w / 2,
                        h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
                    );
                }
            });
            // Ink has to go dark with the room, so it is lit like the card.
            const inkMat = new MeshLambertMaterial({
                map: ink.mat.map,
                transparent: true,
                depthWrite: false,
                polygonOffset: true,
                polygonOffsetFactor: -2
            });
            ink.mesh.material = inkMat as unknown as MeshBasicMaterial;
            ink.mesh.receiveShadow = true;
            ink.mesh.position.y = 0.053;
            mat.add(card, ink.mesh);
            mat.position.set(0, 0, 1.85);
            mat.rotation.y = 0.07;
            scene.add(mat);

            // The dimmer: a hair-thin ring round the die with one bead on it.
            dial = new Group();
            dialMat = new ShaderMaterial({
                transparent: true,
                depthWrite: false,
                uniforms: { p: { value: 0 }, show: { value: 0 } },
                vertexShader:
                    "varying vec2 w;void main(){w=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
                fragmentShader: `uniform float p,show;varying vec2 w;void main(){float r=length(w);
float a=atan(-w.y,w.x);a=mod(a+1.5708,6.28318)/4.71239;if(a>1.02)discard;
float line=smoothstep(.022,.008,abs(r-2.95))*.55;float thick=smoothstep(.055,.035,abs(r-2.95));
float tick=smoothstep(.012,.004,abs(fract(a*12.+.5)-.5)/12.*4.7*2.95)*step(2.95,r)*step(r,3.13)*.6;
float on=step(a,p);float al=max(max(line,tick),thick*on);
gl_FragColor=vec4(mix(vec3(.92,.9,.86),vec3(1.,.78,.36)*1.25,on),al*show);}`
            });
            const ring = new Mesh(new RingGeometry(2.7, 3.2, 128).rotateX(-Math.PI / 2), dialMat);
            ring.position.y = 0.012;
            bead = new Mesh(
                new SphereGeometry(0.19, 24, 16),
                new MeshBasicMaterial({ color: "#fff4dd", transparent: true })
            );
            dial.add(ring, bead);
            scene.add(dial);
            addScreenEffect(c, hush);
        },
        sync: reset
    };

    const drama: Act = {
        name: "stille",
        init: () => turn.init(),
        signal: (from, kind, data) => turn.signal(from, kind, data),
        on: {
            started: () => {
                for (const m of stains.values()) m.visible = false;
                settleAt(0);
                void home(700);
                return show.run(b => b.wait(500));
            },
            settled: e =>
                show.run(async b => {
                    if (e.bust) {
                        // Nobody moves. The number is simply wrong.
                        hud.count.value = e.total;
                        ink.set(String(e.total));
                        N.target = 1.12;
                        N.wide = 0.155;
                        await b.wait(620);
                        return;
                    }
                    const was = N.count;
                    settleAt(e.total);
                    void home(e.total >= 10 ? 1100 : 600);
                    if (!e.counted) {
                        if (e.before === 15) {
                            // The only colour left in the world is three green dots.
                            sfx.ping(0.5, 0.2);
                            void b
                                .tween(700, k => (N.green = k), ease.out)
                                .then(async () => {
                                    await b.wait(900);
                                    await b.tween(1100, k => (N.green = 1 - k));
                                });
                            await b.wait(250);
                            hud.say({ big: "Free." });
                            hud.hush(b.wait(1500));
                            await b.wait(650);
                        }
                        return;
                    }
                    if (e.total !== was)
                        void b.tween(
                            180,
                            k => (mat.position.y = Math.sin(Math.PI * k) * 0.12),
                            ease.linear
                        );
                    if (e.total === 15) {
                        // Somebody switches the room off. Then the one lamp over the table comes on.
                        N.own = true;
                        const d = N.D;
                        await b.tween(
                            90,
                            k => {
                                N.night = k;
                                N.D = mix(d, 1, k);
                            },
                            ease.out
                        );
                        sfx.tok(0.5, 0.5);
                        await b.wait(420);
                        sfx.tok(1.4, 0.3);
                        await b.tween(140, k => (N.night = 1 - k), ease.out);
                        N.own = false;
                        await b.wait(650);
                    } else if (e.total >= 10) await b.wait(200);
                }),
            died: e =>
                show.run(async b => {
                    const p = props.pawns.get(e.id),
                        name = ctx.view().players.find(x => x.id === e.id)?.name ?? "",
                        me = e.id === ctx.me(),
                        wasted = e.livesLost;
                    N.own = true;
                    const after = () => {
                        N.D = 0;
                        N.dry = 1;
                        N.wide = 0.17;
                        turn.reset();
                        settleAt(0);
                        if (p) {
                            props.layDown(p);
                            p.mat.color.lerp(new Color("#77736c"), 0.8);
                        }
                    };
                    if (e.alive <= 1) {
                        hud.black.value = true;
                        after();
                        await b.wait(420);
                        return;
                    }
                    const seat = ctx.seat(e.id),
                        chips = seat.inward.clone().multiplyScalar(-4.45).setY(0.05),
                        side = v3(-seat.inward.z, 0, seat.inward.x);
                    await cut(b, () => {
                        after();
                        // Low, still, straight on: what was saved, and who saved it.
                        ctx.rig.snap(
                            closeUp(
                                ctx,
                                chips
                                    .clone()
                                    .addScaledVector(seat.inward, 3.7)
                                    .addScaledVector(side, 0.9)
                                    .setY(1.75),
                                chips.clone().addScaledVector(seat.inward, -0.7).setY(0.15),
                                40,
                                0.62
                            )
                        );
                    });
                    sfx.thud(0.35);
                    await b.wait(280);
                    hud.say(
                        wasted > 1
                            ? {
                                  big: `${NUMBER_WORDS[wasted] ?? wasted} lives left.`,
                                  small: me ? "You were saving them." : `${name} was saving them.`
                              }
                            : { big: me ? "You." : `${name}.`, small: "Nothing left over." }
                    );
                    hud.hush(b.wait(700 + wasted * 180 + 900));
                    if (wasted > 1) {
                        // A long look. Then one of them falls over, because of course it does.
                        const c = p?.chips.findLast(c => c.resting);
                        await b.wait(120 + wasted * 70);
                        if (c) {
                            c.resting = false;
                            const m = c.mesh,
                                a = m.position.clone(),
                                go = side
                                    .clone()
                                    .multiplyScalar(-1.5)
                                    .addScaledVector(seat.inward, 0.9);
                            void (async () => {
                                await b.tween(
                                    200,
                                    k => {
                                        m.position.y = 0.05 + 0.2 * k;
                                        m.rotation.set(0, Math.atan2(-go.z, go.x), 0);
                                        m.rotateX((Math.PI / 2) * k);
                                    },
                                    ease.out
                                );
                                await b.tween(
                                    560,
                                    k => {
                                        m.position.copy(a).addScaledVector(go, k).setY(0.25);
                                        m.rotation.set(0, Math.atan2(-go.z, go.x), 0);
                                        m.rotateX(Math.PI / 2);
                                        m.rotateY(-k * 6);
                                    },
                                    ease.out
                                );
                                await b.tween(
                                    260,
                                    k => {
                                        m.position.y = 0.25 - 0.2 * k;
                                        m.rotation.set(0, Math.atan2(-go.z, go.x), 0);
                                        m.rotateX((Math.PI / 2) * (1 - k));
                                    },
                                    ease.bounce
                                );
                                sfx.tok(1, 0.5);
                            })();
                        }
                        await b.wait(560 + wasted * 60);
                    } else await b.wait(560);
                    ctx.rig.snap(ctx.rig.home);
                    void home(0);
                    N.own = false;
                    void b.wait(500).then(() => b.tween(2600, k => (N.dry = 1 - k)));
                    await b.wait(260);
                }),
            owed: e =>
                show.run(async b => {
                    N.own = true;
                    const chip = props.take(e.id),
                        d0 = N.D / Math.max(0.2, 1 - turn.p * 0.36);
                    // In.
                    const inhale = ctx.rig.home;
                    void ctx.rig.to({ ...inhale, fov: (inhale.fov ?? 42) - 3 }, 620);
                    if (chip) {
                        paint.set(chip, chip.mesh.material);
                        chip.mesh.material = ash;
                    }
                    const f = turn.finish(b, 620);
                    await b.tween(
                        620 * (1 - turn.p) + 1,
                        () => (N.D = d0 * (1 - turn.p * 0.36)),
                        ease.linear
                    );
                    void f;
                    // Hold.
                    await b.wait(190);
                    // Out: the colour comes back from the middle, and one chip does not get any.
                    sfx.hiss(1500, 0.12);
                    settleAt(0);
                    N.grey = 1;
                    const d1 = N.D,
                        wide = back(ctx, { pos: v3(0, 11.6, 13.9), look: v3(0, 0, 1.1), fov: 44 });
                    void ctx.rig.to(wide, 1250, x => 1 - (1 - x) ** 2.2);
                    void b.tween(
                        1250,
                        k => {
                            center(v3(0, 0, 0));
                            N.wave = 0.05 + k * 1.75;
                            N.D = d1 * (1 - smooth(0, 0.55, k));
                        },
                        x => 1 - (1 - x) ** 1.7
                    );
                    for (const p of props.pawns.values()) {
                        if (p.down) continue;
                        p.busy = true;
                        void b
                            .tween(
                                760,
                                k => (p.body.position.y = Math.sin(Math.PI * k) * 0.3),
                                ease.linear,
                                330
                            )
                            .then(() => (p.busy = false));
                    }
                    if (chip) {
                        const m = chip.mesh;
                        void b.wait(420).then(async () => {
                            stain(chip);
                            await b.tween(800, k => (m.position.y = 0.05 - 0.16 * k), ease.in);
                            m.visible = false;
                        });
                    }
                    hud.say({ big: "Owe drahn." });
                    hud.hush(b.wait(1300));
                    await b.wait(1250);
                    N.wave = N.grey = 0;
                    N.D = N.target;
                    N.own = false;
                    turn.reset();
                    void home(0.0001 + 900);
                    void ctx.rig.release(900);
                    await b.wait(120);
                }),
            over: e =>
                show.run(async b => {
                    const p = props.pawns.get(e.winner),
                        name = ctx.view().players.find(x => x.id === e.winner)?.name ?? "",
                        me = e.winner === ctx.me();
                    N.own = true;
                    settleAt(0);
                    ink.set("");
                    if (!p) {
                        hud.black.value = false;
                        return;
                    }
                    const s = ctx.seat(e.winner),
                        at = s.pos.clone(),
                        side = v3(-s.inward.z, 0, s.inward.x);
                    // One lamp, one player, and all the empty places.
                    N.D = 1;
                    N.dry = 0;
                    N.wide = 0.1;
                    lampAt.copy(at).setY(0.1);
                    lampFrom.copy(s.inward).multiplyScalar(5.5).setY(9.5);
                    ctx.rig.snap(
                        closeUp(
                            ctx,
                            at.clone().multiplyScalar(0.28).addScaledVector(side, 1.7).setY(1.7),
                            at.clone().setY(0.2),
                            38,
                            0.4
                        )
                    );
                    await b.wait(260);
                    hud.black.value = false;
                    sfx.tok(1.4, 0.3);
                    await b.wait(750);
                    hud.say({
                        big: me ? "You." : `${name}.`,
                        small: me ? "Nobody left to tell." : "Nobody left to tell."
                    });
                    await b.wait(700);
                    // Morning.
                    void ctx.rig.to(
                        closeUp(
                            ctx,
                            s.inward.clone().multiplyScalar(9.5).addScaledVector(side, -3).setY(7.2),
                            at.clone().multiplyScalar(0.16).setY(-0.2),
                            42,
                            1
                        ),
                        6200,
                        ease.inOut
                    );
                    p.busy = true;
                    void b
                        .tween(
                            4600,
                            k => {
                                N.dawn = k;
                                N.D = 1 - smooth(0, 0.6, k);
                                N.wave = 2.2 * smooth(0.02, 0.8, k);
                                center(at.clone().setY(0.2));
                            },
                            ease.linear
                        )
                        .then(async () => {
                            N.lamp = 0;
                            for (let i = 0; i < 6; i++) {
                                await b.tween(
                                    420,
                                    k => (p.body.position.y = Math.sin(Math.PI * k) * 0.45),
                                    ease.linear
                                );
                                await b.wait(280);
                            }
                        });
                    await b.wait(1300);
                })
        },
        update(dt, t) {
            if (!show.ready) return;
            show.update(dt);
            turn.update();
            if (!N.own) {
                // Losing the world is slow. Getting a bit of it back under the hand is immediate.
                const to = N.target * (1 - turn.p * 0.36);
                N.D = damp(N.D, to, turn.p > 0 ? 9 : to > N.D ? 2.6 : 5, dt);
            } else if (N.target > 1 && N.count) N.D = damp(N.D, 1, 5, dt);
            const D = clamp(N.D),
                dark = smooth(0.12, 0.9, D),
                sat = 1 - smooth(0.05, 0.72, D),
                pool =
                    N.count >= 10 || N.D > 0.3
                        ? mix(0.43, N.wide, smooth(0.3, 1, D)) + turn.p * 0.3 * D
                        : 0.43;
            props.hop = 1 - smooth(0.2, 0.85, D);
            props.rattle = 0;
            const bg = ctx.stage.scene.background as Color;
            bg.copy(WALL)
                .lerp(PALE, N.dry * 0.9)
                .lerp(NIGHT, dark);
            floorMat.color.copy(bg);
            const fog = ctx.stage.scene.fog as Fog,
                far = ctx.stage.camera.position.length();
            fog.color.copy(bg);
            fog.near = far + 7;
            fog.far = far + 26;
            sun.intensity = mix(3, 3.4, N.dry) * (1 - dark) * (1 - N.night);
            sun.color.copy(SUN).lerp(new Color("#ffffff"), N.dry);
            if (N.dry > 0.02 && !N.dawn) sun.position.set(-1.5 - 4.5 * (1 - N.dry), 12, 1);
            else sun.position.set(-6, 10, 2);
            if (N.dawn > 0) {
                // The sun walks round the table like the hand of a clock.
                const a = mix(-2.7, -1.15, N.dawn),
                    h = mix(1.6, 9, N.dawn);
                sun.position.set(Math.cos(a) * 11, h, Math.sin(a) * 9);
                sun.color.set("#ff9a4a").lerp(SUN, smooth(0.1, 0.9, N.dawn));
                sun.intensity = 3.4 * smooth(0, 0.35, N.dawn);
            }
            sky.intensity = (mix(1.3, 2, N.dry) * (1 - dark) + 0.018) * (1 - N.night);
            lamp.position.copy(lampAt).add(lampFrom);
            lamp.target.position.copy(lampAt);
            lamp.angle = pool;
            lamp.penumbra = mix(0.95, 0.32, smooth(0.3, 1, D));
            lamp.intensity = N.lamp * 2.9 * smooth(0.12, 0.6, D) * (1 - N.night) * (1 - N.green * 0.6);
            pip.intensity = N.green * 3.2;
            hush.set("sat", Math.min(sat, 1 - N.dry * 0.86, 1 - N.grey));
            hush.set("wave", N.wave);
            hush.set("green", N.green);
            const v = ctx.view(),
                hint = (turn.open ? 1 : turn.turning ? 0.9 : 0) * (N.own && !turn.turning ? 0 : 1),
                u = dialMat.uniforms;
            u["show"]!.value = damp(u["show"]!.value, hint, 7, show.rdt);
            u["p"]!.value = turn.angle / (Math.PI * 1.5);
            dial.visible = u["show"]!.value > 0.01 && v.phase === "playing";
            const a = turn.angle - Math.PI / 2;
            bead.position.set(Math.cos(a) * 2.95, 0.12, -Math.sin(a) * 2.95);
            bead.scale.setScalar(1 + (turn.grabbed ? 0.35 : turn.open ? 0.1 * Math.sin(t * 2.4) : 0));
            (bead.material as MeshBasicMaterial).opacity = u["show"]!.value;
            hud.mood.value = Math.round(Math.max(dark, N.night) * 25) / 25;
        }
    };
    return {
        world,
        seats: props.act,
        extra: [drama],
        hud: makeHud(hud, {
            owe: "Owe drahn",
            hint: "or turn the ring around the die",
            css: `.dh{--ink:#2a1a08;--font:Vollkorn,serif;--r:2px;--pip:50%;--off:rgba(0,0,0,.16);--numfont:500 104px/.8 Vollkorn,serif;font-size:18px;font-weight:500}
.dh .num,.dh .who,.dh .do{transition:opacity .6s,color .6s}.dh .num{font-variant-numeric:lining-nums tabular-nums}
.dh.deep{--ink:#d9d4ca;--off:rgba(255,255,255,.16)}.dh.deep .who>div:not(.on):not(.dead){opacity:.62}.dh.deep .who i u{filter:saturate(calc(1 - var(--m)*.6))}
.dh .who i u{height:9px;max-width:9px}
.dh .who>div.on b{text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:2px}
.dh .num{top:92px;left:0;right:0;text-align:center;opacity:calc(1 - var(--m)*1.15)}
.dh .do button{background:none;color:var(--ink);font-size:23px;border-radius:0;border-top:2px solid var(--ink);flex:1 1 130px;max-width:230px;min-height:66px}
.dh .do .pick{border-top:6px solid var(--c);flex-basis:80px}
.dh .cap{font-size:30px;bottom:122px;color:var(--ink)}.dh .hint{bottom:98px;font-size:16px;font-style:italic}
@media (min-width:700px){.dh .num{left:28px;right:auto;top:18px;font-size:140px}}`
        })
    };
}
