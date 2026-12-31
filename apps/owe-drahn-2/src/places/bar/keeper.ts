/**
 * The barkeeper. Nobody has ever seen more of him than his shadow: he works behind the onyx.
 * This is the wall of lit stone he passes along, and the pictures of him it needs.
 */
import {
    BufferAttribute,
    PlaneGeometry,
    ShaderMaterial,
    type BufferGeometry,
    type Texture
} from "three";
import { calm, clamp, merge, mix, noise, picture, smooth } from "../kit.ts";

/** Where the lit stone is. */
export const WALL = { z: -9.1, low: -1.35, high: 1.3, bay: 3.8 };
/** One picture of him is this many units wide and high. */
const SIZE = 3.1;

type G = CanvasRenderingContext2D;
/** Each picture is 100 x 100, his middle at 50, his feet somewhere far below. He looks to the right. */
const POSES: ((g: G) => void)[] = [
    // From the side: hair with a parting and a lot of pomade, a nose, a small moustache, a bow tie.
    g => {
        g.fill(
            new Path2D(
                "M42 47C42 42 40 39 38 34C35 26 36 15 44 10.500C52 6.500 62 8 64.500 14C65 16.500 64.500 18 65 20.500L70.500 28.200C70.800 29.600 69.500 30 67 30.200L69.500 33L66.500 34.200L66.800 36.800C67.300 40.500 65.500 42.500 61 42.300C58.500 42.200 57.500 43.500 57.500 47L62.500 45.500L62 53.500L58 51.500C66 57 70 66 70 78L70 100L30 100L29 76C28 62 32 52 42 47Z"
            )
        );
    },
    // Both hands on the shaker, next to his ear. The arm turns around (50, 58).
    g => {
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 10.5;
        g.stroke(new Path2D("M50 60L74 67"));
        g.lineWidth = 8;
        g.stroke(new Path2D("M74 67L86 47"));
        g.lineWidth = 6.5;
        g.stroke(new Path2D("M52 58L72 54L80 37"));
        g.translate(85, 32);
        g.rotate(0.62);
        g.fill(
            new Path2D(
                "M-5.500 17L-7.500 -4L-5 -7L-3.600 -11L-3.600 -15L3.600 -15L3.600 -11L5 -7L7.500 -4L5.500 17Z"
            )
        );
    },
    // A glass held up to the light.
    g => {
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 10.5;
        g.stroke(new Path2D("M50 61L71 74"));
        g.lineWidth = 7.5;
        g.stroke(new Path2D("M71 74L86 58"));
        g.fill(
            new Path2D(
                "M77 30Q79 45 87.500 46.500L87.500 55L82 57L95 57L90.500 55L90.500 46.500Q99 45 101 30Z"
            )
        );
    },
    // He has turned round, looks at the table and lifts a glass to whoever is dead.
    g => {
        g.fill(
            new Path2D(
                "M43 47L43.500 42C38 38 36 31 36 24C36 13 41 8 50 8C59 8 64 13 64 24C64 31 62 38 56.500 42L57 47L51 50.500L58 47.500L58 55L51.500 52L68 56C76 59 79 66 80 78L81 100L19 100L20 78C21 66 24 59 32 56L48.500 52L42 55L42 47.500L49 50.500ZM36.500 23L33.800 22.500L34.500 30L37.500 31ZM63.500 23L66.200 22.500L65.500 30L62.500 31Z"
            )
        );
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 11;
        g.stroke(new Path2D("M73 64L86 72"));
        g.lineWidth = 7.5;
        g.stroke(new Path2D("M86 72L84 47"));
        g.fill(new Path2D("M71 21Q73 33 82.800 34L82.800 48L85.800 48L85.800 34Q95 33 97 21Z"));
    },
    // The other hand, with a cloth. It goes round and round, so it is a picture of its own.
    g => {
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 9;
        g.stroke(new Path2D("M54 62L68 60"));
        g.lineWidth = 6.5;
        g.stroke(new Path2D("M68 60L80 42"));
        g.fill(new Path2D("M75 34L86 27L95 35L88 43L91 60L84 64L80 50L74 43Z"));
    },
    // The shaker tipped over a glass that stands on the counter, and a thread of drink between them.
    g => {
        g.lineCap = g.lineJoin = "round";
        g.lineWidth = 10.5;
        g.stroke(new Path2D("M50 60L66 55"));
        g.lineWidth = 8;
        g.stroke(new Path2D("M66 55L73 37"));
        g.lineWidth = 1.8;
        g.stroke(new Path2D("M83.500 38L84 66"));
        g.fill(new Path2D("M72.500 55.500L84 70L95.500 55.500Z"));
        g.fillRect(83.2, 68, 1.7, 17);
        g.fillRect(76.5, 84.5, 15, 1.8);
        g.translate(74, 31);
        g.rotate(2.05);
        g.fill(new Path2D("M-5.500 17L-7.500 -4L-5 -7L-3.600 -11L3.600 -11L5 -7L7.500 -4L5.500 17Z"));
    }
];
/** All his pictures in one, white on black, soft at the edges. */
const shadows = () => {
    const t = picture(256 * POSES.length, 256, g => {
        g.fillStyle = "#000";
        g.fillRect(0, 0, 256 * POSES.length, 256);
        g.fillStyle = g.strokeStyle = "#fff";
        POSES.forEach((pose, i) => {
            g.save();
            g.beginPath();
            g.rect(i * 256, 0, 256, 256);
            g.clip();
            g.translate(i * 256, 0);
            // A little room on the sides, so that nothing bleeds into the next picture.
            g.scale(2.56, 2.56);
            pose(g);
            g.restore();
        });
    });
    t.colorSpace = "";
    return t;
};

/** A sheet of stone from x0 to x1. `back`: he can walk behind it. */
export function sheet(x0: number, x1: number, back: boolean, dim = 1): BufferGeometry {
    const h = WALL.high - WALL.low,
        g = new PlaneGeometry(x1 - x0, h).translate((x0 + x1) / 2, (WALL.low + WALL.high) / 2, 0),
        p = g.getAttribute("position"),
        uv = new Float32Array(p.count * 2),
        kind = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        uv.set([p.getX(i), p.getY(i)], i * 2);
        kind.set([back ? 1 : 0, dim], i * 2);
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setAttribute("kind", new BufferAttribute(kind, 2));
    return g;
}
export const sheets = (gs: BufferGeometry[]) => merge(gs);

export const wallMaterial = (stone: Texture) =>
    new ShaderMaterial({
        uniforms: {
            stone: { value: stone },
            shade: { value: shadows() },
            level: { value: 1 },
            heat: { value: 0 },
            red: { value: 0 },
            t: { value: 0 },
            /** A wave of light that runs outwards from the middle, and how strong it is. */
            wave: { value: 99 },
            surge: { value: 0 },
            /** x, looks to (1 or -1), how far behind the stone, how much of him. */
            him: { value: [0, 1, 0, 1] },
            /** How much of: from the side, shaking, holding a glass, turned to us. */
            pose: { value: [1, 0, 1, 0] },
            /** How much of: the cloth, pouring. */
            more: { value: [1, 0] },
            /** Shaker: angle and height. Cloth: angle. Head: how far it is tilted. */
            jig: { value: [0, 0, 0, 0] }
        },
        vertexShader: `attribute vec2 kind;varying vec2 p,k;
void main(){p=uv;k=kind;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 p,k;
uniform sampler2D stone,shade;uniform float level,heat,red,t,wave,surge;uniform vec4 him,pose,jig;uniform vec2 more;
float h(float x){return fract(sin(x*91.7)*4375.5);}
float cell(float i,vec2 q,float soft){if(q.x<.02||q.x>.98||q.y<0.||q.y>.98)return 0.;
return texture2D(shade,vec2((i+q.x)/${POSES.length.toFixed(1)},q.y),soft).r;}
vec2 turn(vec2 q,vec2 c,float a){q-=c;return vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a))+c;}
void main(){
float bay=floor(p.x/${WALL.bay.toFixed(1)}+.5),bx=p.x-bay*${WALL.bay.toFixed(1)};
vec2 u=vec2(p.x/${WALL.bay.toFixed(1)}+.5,(p.y-(${WALL.low.toFixed(2)}))/${(WALL.high - WALL.low).toFixed(2)});
vec3 c=texture2D(stone,u).rgb;
// Bulbs behind it, four to a pane. At the end of the line they starve.
float bulb=floor(p.x/.95),d=p.x-(bulb+.5)*.95;
float hot=.62+.5*exp(-(d*d*5.+(p.y+.1)*(p.y+.1)*1.1));
float side=p.x/.95-bulb,sick=heat*smoothstep(.3,.8,mix(h(bulb+3.),h(bulb+4.),smoothstep(.1,.9,side)));
float l=level*(1.-sick*(.34+.3*sin(t*6.+p.x*2.1)));
float ring=abs(abs(p.x)-wave);l+=surge*exp(-ring*ring*.55)*k.x;
float s=0.;
if(k.x>.5){vec2 q=vec2((p.x-him.x)*him.y,p.y-(${WALL.low.toFixed(2)})+.44)/${SIZE.toFixed(2)};q.x+=.5;float so=him.z;
// Only what is above his collar turns with the head.
vec2 hd=turn(q,vec2(.5,.53),jig.w*smoothstep(.5,.6,q.y));
s=max(cell(0.,hd,so)*pose.x,cell(3.,q,so)*pose.w);
s=max(s,cell(1.,turn(q-vec2(0.,jig.y),vec2(.5,.42),jig.x),so)*pose.y);
s=max(s,cell(2.,q-vec2(0.,jig.z*.05),so)*pose.z);
s=max(s,cell(4.,turn(q-vec2(jig.z*.12,0.),vec2(.54,.38),jig.z),so)*more.x);
s=max(s,cell(5.,q,so)*more.y);
s*=him.w;}
vec3 tint=mix(vec3(1.,.24,.05),vec3(1.,.9,.74),smoothstep(.12,.95,l));
c=pow(max(c,0.),vec3(1.+.9*(1.-min(1.,l))));
vec3 o=c*tint*l*hot*1.75;
o+=c*vec3(1.,.07,.02)*red*1.5*(1.-smoothstep(-.4,4.2,p.y-(${WALL.low.toFixed(2)})));
o*=1.-.94*smoothstep(.1,.9,s);
gl_FragColor=vec4(max(o*k.y,0.),1.);}`
    });

export type Doing = "walk" | "polish" | "shake" | "pour" | "watch" | "toast";
/** What he does all night. */
export class Keeper {
    x = -0.34;
    doing: Doing = "polish";
    /** Seconds in the present occupation. */ since = 0;
    /** Where nobody's name hangs in front of him, the best one first. */ spots = [0, -3.4, 3.4];
    private dir = 1;
    /** Where he looks once he has arrived. */ private look = 1;
    private to = 0;
    private until = 7;
    private near = 1;
    private weight = [1, 0, 1, 0, 1, 0];
    /** The head follows what he does, a little late. */ private tilt = 0;
    /** A full glass stands at this place on the counter. Returns where it slides to. */
    served: (x: number) => number = x => x;
    /** Asked before every walk: where can one see him right now? */ asked = () => {};
    private rnd = 5;
    /** Seconds until he makes the next drink. */ private next = 16;
    /** Tells the sound. */ heard: (what: Doing) => void = () => {};
    constructor(private readonly m: ShaderMaterial) {}
    private dice() {
        this.rnd = (this.rnd * 16807) % 2147483647;
        return this.rnd / 2147483647;
    }
    start(d: Doing, seconds: number) {
        // In the dark nobody sees him walk. He simply stands there.
        if (d === "toast") this.x = this.to = this.spots[(this.at = 0)]!;
        this.doing = d;
        this.since = 0;
        this.until = seconds;
        if (d === "shake") this.next = 26 + this.dice() * 18;
        this.heard(d);
    }
    /** Which place he has, or is on his way to. */ private at = 0;
    private go() {
        this.asked();
        // Turn round where he stands, go somewhere else, or leave the picture for a moment.
        const { spots } = this,
            away = this.at >= spots.length,
            soon = this.next < 8,
            r = this.dice();
        if (soon || away || this.at === 0)
            this.at = soon || away || r < 0.55 ? 0 : 1 + Math.floor(this.dice() * spots.length);
        else this.at = 0;
        const s = spots[this.at] ?? (this.dice() < 0.5 ? -1 : 1) * 7,
            side = Math.abs(s - this.x) < 1 ? -this.look : this.dice() < 0.5 ? -1 : 1;
        this.look = side;
        // His hands need the room in front of him, so he stands a little behind the middle.
        this.to = s - side * 0.34;
        this.start("walk", 99);
    }
    /** A drink, now, or as soon as he is where one can see it. */
    mix() {
        if (calm) return;
        this.next = 0;
        if (this.at === 0 && this.doing !== "walk") this.start("shake", 3.4);
        else this.go();
    }
    step(dt: number, t: number) {
        this.since += dt;
        this.next -= dt;
        if (this.doing === "walk") {
            const way = this.to - this.x;
            if (Math.abs(way) > 0.02) this.dir = Math.sign(way);
            this.x += clamp(way, -dt * 0.95, dt * 0.95);
            if (Math.abs(way) < 0.02) {
                this.dir = this.look;
                if (this.at >= this.spots.length) this.start("polish", 1.5);
                else if (this.next < 0 && this.at === 0) {
                    this.start("shake", 3.4);
                } else this.start("polish", (this.at ? 3 : 7) + this.dice() * 4);
            }
        } else if (this.since > this.until) {
            if (calm) this.start("polish", 30);
            else if (this.doing === "shake") this.start("pour", 1.7);
            else if (this.doing === "pour") {
                // There it goes. He looks after it.
                const from = this.x + this.dir * SIZE * 0.34;
                this.look = Math.sign(this.served(from) - this.x) || this.dir;
                this.start("watch", 2.6);
            } else this.go();
        }
        const d = this.doing,
            is = (x: Doing) => (d === x ? 1 : 0),
            goal = [1 - is("toast"), is("shake"), is("polish"), is("toast"), is("polish"), is("pour")],
            k = Math.min(1, dt * (d === "toast" ? 9 : 6));
        this.weight = this.weight.map((w, i) => mix(w, goal[i]!, k));
        if (d === "watch" && this.since > 0.25) this.dir = this.look;
        // While he walks he is further back, so his edges are softer.
        this.near = mix(this.near, d === "walk" ? 1 : 0, Math.min(1, dt * 2.5));
        const u = this.m.uniforms,
            swing =
                d === "shake" && !calm
                    ? smooth(0.35, 0.8, this.since) * smooth(3.3, 2.9, this.since)
                    : 0,
            beat = Math.sin(this.since * 19);
        u["him"]!.value = [this.x, this.dir, 0.4 + this.near * 2.3, 1 - this.near * 0.22];
        u["pose"]!.value = this.weight.slice(0, 4);
        u["more"]!.value = this.weight.slice(4);
        // Now and then he holds the glass up and looks through it, or down at what he does. Never regular.
        const mood = noise(t * 0.45, 7),
            nod =
                d === "polish"
                    ? mix(-0.2, 0.17, smooth(0.36, 0.64, mood))
                    : d === "pour"
                      ? -0.2
                      : d === "shake"
                        ? 0.1
                        : 0;
        if (!calm) this.tilt = mix(this.tilt, nod, Math.min(1, dt * 3));
        // Two rounds with the cloth, a pause, two more.
        const rub = calm ? 0 : Math.sin(t * 4.6) * smooth(0.3, 0.42, noise(t * 0.6, 21));
        u["jig"]!.value = [beat * 0.1 * swing, beat * 0.022 * swing, rub * 0.15, this.tilt];
    }
}
