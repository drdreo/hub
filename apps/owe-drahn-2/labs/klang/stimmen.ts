/**
 * Stimmen: the table is a choir of regulars who can't form a sentence. They hum the count, and like a crowd before a
 * penalty the hum climbs and opens from "mmm" through "ooh" to "aah". The jokes live in the pauses.
 */
import {
    clamp,
    Desk,
    glide,
    HERE,
    line,
    mix,
    pop,
    semis,
    Voice,
    type HitOpts,
    type Material,
    type Place
} from "./desk.ts";
import { Take, type Phase, type Roll, type Who } from "./take.ts";

/** Mouth shapes: three resonances of a grown man, how loud, how wide open the picture shows it, how round. */
const VOWEL: Record<string, [number, number, number, number, number, number]> = {
    a: [760, 1280, 2560, 1, 1, 0.3],
    ä: [620, 1720, 2480, 0.95, 0.8, 0],
    e: [420, 2050, 2660, 0.9, 0.5, 0],
    i: [285, 2260, 3010, 0.8, 0.28, 0],
    o: [440, 820, 2540, 1, 0.65, 1],
    u: [320, 740, 2360, 0.9, 0.3, 1],
    ö: [400, 1480, 2240, 0.95, 0.5, 1],
    "@": [500, 1400, 2450, 0.8, 0.4, 0.3],
    m: [255, 1050, 2200, 0.42, 0, 0],
    n: [270, 1500, 2500, 0.42, 0.12, 0],
    j: [280, 2200, 2950, 0.55, 0.2, 0],
    w: [310, 760, 2300, 0.5, 0.15, 1],
    l: [370, 1250, 2650, 0.6, 0.3, 0],
    r: [480, 1350, 2100, 0.7, 0.4, 0]
};
/** Noises made without the vocal cords: [centre, Q, level] */
const NOISE: Record<string, [number, number, number]> = {
    s: [6200, 1.6, 0.34],
    S: [2900, 1.1, 0.6],
    f: [4800, 0.5, 0.26],
    x: [1500, 1.8, 0.55]
};
const BURST: Record<string, [number, number, number]> = {
    p: [900, 0.9, 0.9],
    b: [700, 0.9, 0.55],
    t: [3800, 1.2, 0.75],
    d: [3000, 1.2, 0.45],
    k: [1900, 1.8, 0.8],
    g: [1600, 1.8, 0.5]
};
/** sound, seconds, pitch from, pitch to (semitones). Read them out loud. */
export const SAY = {
    oida: "o.17/4>2 i.09/2>1 d.045 a.3/0>-4",
    nageh: "n.07/2 a.2/4>3 g.05 e.36/1>-5",
    joeh: "j.05/1 o.13/3>1 e.34/-1>-4",
    uiuiui: "u.08/5 i.1/8 u.07/6 i.1/9 u.07/7 i.26/11>5",
    jo: "j.06/6 ö.5/10>4",
    auweh: "a.14/5 u.09/3 w.05/2 e.45/2>-7",
    hopp: "h.04 o.1/5>7 p.05",
    na: "n.09/0>2 a.24/3>9",
    he: "h.05 e.17/6>2",
    psst: "p.02 s.17 t.03",
    du: "d.045 u.26/8>2",
    iii: "_.02 i.42/1>12",
    servas: "s.1 e.13/4>5 r.07/3 w.05/2 a.19/1>-3 s.12",
    bravo: "b.045 r.09/2 a.24/6>7 w.05/3 o.34/3>-3",
    hoch: "h.04 o.3/5>4 x.12",
    mh: "m.17/1>-2",
    mhm: "m.1/-1>0 h.04 m.16/3>4",
    hm: "h.05 m.2/3>-3",
    pff: "p.02 f.34",
    ahem: "x.07 @.05/-3 _.05 x.05 m.17/-2>-5",
    puh: "p.03 h.05 u.42/3>-7",
    schsch: "S.62",
    ups: "u.09/6>8 p.05 s.13",
    baba: "b.04 a.13/4 b.04 a.26/1>-2"
};
const EVEN = [0, 0, 0.8, 1.2, 0, -0.7, -0.8, 0.3, -2.4, 1, 0.8, 2.4, 2, 1.4, 1.3, 1];
interface Sung {
    hz: number;
    /** Length of the throat: small people have high resonances. */ size: number;
    rough: number;
    speed: number;
    v: number;
}
/** One voice per look, matching the names the bots carry: me, Resi, Sepp, Vroni, Franzl, Mitzi, Poldi, Burgi. */
const CAST: Sung[] = [
    { hz: 138, size: 1.02, rough: 0.1, speed: 1, v: 1 },
    { hz: 226, size: 1.15, rough: 0, speed: 1.05, v: 0.9 },
    { hz: 88, size: 0.94, rough: 0.5, speed: 0.86, v: 1.1 },
    { hz: 272, size: 1.2, rough: 0, speed: 1.15, v: 0.85 },
    { hz: 122, size: 1.0, rough: 0.2, speed: 1.12, v: 1 },
    { hz: 318, size: 1.26, rough: 0, speed: 1.1, v: 0.8 },
    { hz: 76, size: 0.9, rough: 0.7, speed: 0.8, v: 1.15 },
    { hz: 188, size: 1.09, rough: 0.15, speed: 0.95, v: 1 }
];
interface Phone {
    p: string;
    sec: number;
    a: number;
    b: number;
}
const parse = (s: string): Phone[] =>
    [...s.matchAll(/([a-zäöüSx@_])([\d.]+)(?:\/(-?[\d.]+)(?:>(-?[\d.]+))?)?/g)].map(m => ({
        p: m[1]!,
        sec: Number(m[2]),
        a: Number(m[3] ?? NaN),
        b: Number(m[4] ?? m[3] ?? NaN)
    }));

export interface SayOpts {
    gain?: number;
    up?: number;
    speed?: number;
    place?: Place;
    /** 0 sung .. 1 whispered */ whisper?: number;
    send?: number;
}

export class Stimmen extends Take {
    private voice: PeriodicWave;
    private others: Who[] = [];
    private crowd: GainNode;
    private pitches: OscillatorNode[] = [];
    private forms: BiquadFilterNode[] = [];
    private tremble: GainNode;
    private lastWord = "";
    private nextMutter = 0;
    constructor(d: Desk) {
        super(d);
        const ac = d.ac,
            n = 40,
            re = new Float32Array(n),
            im = new Float32Array(n);
        // The buzz of the vocal cords: strong low partials, scattered phases so it does not spike.
        for (let k = 1; k < n; k++) {
            const a = k ** -1.05,
                ph = k * k * 0.31;
            re[k] = a * Math.sin(ph);
            im[k] = a * Math.cos(ph);
        }
        this.voice = ac.createPeriodicWave(re, im);
        const g = (v: number, to: AudioNode | AudioParam) => {
            const x = ac.createGain();
            x.gain.value = v;
            x.connect(to as AudioNode);
            return x;
        };
        this.crowd = g(0, d.mix);
        this.crowd.connect(g(0.7, d.room));
        const wob = g(1, this.crowd);
        const shake = ac.createOscillator();
        shake.frequency.value = 6.3;
        this.tremble = g(0, wob.gain);
        shake.connect(this.tremble);
        shake.start();
        const mouths = [0, 1, 2].map(i => {
            const f = ac.createBiquadFilter();
            f.type = "bandpass";
            f.Q.value = [4, 7, 9][i]!;
            f.connect(g([1, 0.75, 0.4][i]!, wob));
            this.forms.push(f);
            return f;
        });
        // Six people, three of them an octave up, none of them quite agreeing on the note.
        [-14, 9, 1197, 1211, -1204, 16].forEach((cents, i) => {
            const o = ac.createOscillator(),
                p = ac.createStereoPanner(),
                drift = ac.createOscillator();
            o.setPeriodicWave(this.voice);
            o.detune.value = cents;
            drift.frequency.value = 4.3 + i * 0.37;
            drift.connect(g(11 + i * 2, o.detune));
            drift.start();
            p.pan.value = [-0.5, 0.5, -0.25, 0.3, 0, 0.1][i]!;
            const lvl = g([0.5, 0.5, 0.36, 0.34, 0.42, 0.4][i]!, p);
            for (const m of mouths) p.connect(m);
            o.connect(lvl);
            o.start();
            this.pitches.push(o);
        });
        this.shape(d.now(), 0, 0.01);
    }
    /** Who is alive and sitting round the table. The act keeps this up to date. */
    seat(all: Who[]) {
        this.others = all;
    }
    note(n: number) {
        return 130.81 * semis(n);
    }
    private shape(t: number, n: number, tau: number) {
        const k = clamp(n / 15),
            // mmm .. ooo .. aaa
            f =
                k < 0.5
                    ? [mix(270, 430, k * 2), mix(760, 850, k * 2), 2300]
                    : [mix(430, 800, k * 2 - 1), mix(850, 1300, k * 2 - 1), 2550];
        for (const o of this.pitches) glide(o.frequency, this.note(n), t, tau);
        this.forms.forEach((b, i) => glide(b.frequency, f[i]!, t, tau));
        glide(this.tremble.gain, n >= 11 ? (n - 10) * 0.09 : 0, t, 0.1);
    }
    private rest(n: number) {
        // Some notes sit on a resonance and jump out; the list evens them out, taken from check.mjs.
        return n ? 10 ** ((-29 + n * 1.12 + EVEN[Math.min(15, n)]!) / 20) : 0;
    }
    /** The crowd leans in for a moment, then goes back to humming. */
    private swell(t: number, n: number, peak: number, sec: number) {
        glide(this.crowd.gain, peak, t, 0.06);
        this.crowd.gain.setTargetAtTime(this.rest(n), t + sec, 0.22);
        // Nobody can hum at full strength for a whole minute.
        this.crowd.gain.setTargetAtTime(this.rest(n) * 0.5, t + sec + 3, 3);
        this.d.mark("crowd", t, peak, { end: t + sec, round: n });
    }
    private quiet(t: number, tau = 0.012) {
        glide(this.crowd.gain, 0, t, tau);
    }
    set(n: number, phase: Phase) {
        this.n = n;
        this.phase = phase;
        const t = this.d.now();
        this.shape(t, n, 0.05);
        glide(this.crowd.gain, phase === "playing" ? this.rest(n) : 0, t, 0.2);
    }
    tick(now: number) {
        // Between moves somebody always has something to mumble.
        if (this.phase !== "playing" || now < this.nextMutter) return;
        const first = this.nextMutter === 0;
        this.nextMutter = now + mix(5, 2.2, this.n / 15) * this.d.about(0.45);
        const w = this.any();
        if (first || !w || this.n < 3) return;
        const up = this.n * 0.35,
            words = this.n >= 12 ? ["uiuiui", "auweh", "mhm"] : ["mh", "mhm", "hm", "joeh"];
        this.say(words[Math.floor(this.d.rnd() * words.length)] as keyof typeof SAY, w, now + 0.05, {
            gain: 0.17 + this.n * 0.007,
            up,
            whisper: 0.25
        });
    }
    private any(not?: string) {
        const l = this.others.filter(w => !w.me && w.id !== not);
        return l[Math.floor(this.d.rnd() * l.length)];
    }
    /** Speak. Returns the moment the mouth closes. */
    say(word: keyof typeof SAY | (string & {}), w: Who, t: number, o: SayOpts = {}): number {
        const d = this.d,
            c = CAST[w.look % 8]!,
            ph = parse(SAY[word as keyof typeof SAY] ?? word),
            sp = (o.speed ?? 1) * c.speed,
            total = ph.reduce((a, p) => a + p.sec, 0) / sp,
            air = clamp(o.whisper ?? 0.06),
            v = new Voice(d, o.place ?? w.place, (o.gain ?? 1) * c.v * 1.7, o.send ?? 0.22),
            end = t + total + 0.05;
        // Cords and breath feed four resonances, the hiss of consonants goes round them.
        const cords = v.gain(0, null),
            breath = v.gain(0, null),
            hiss = v.gain(0),
            noise = v.filter("bandpass", 3000, 1.2, hiss);
        const f = [0, 1, 2, 3].map(i => {
            const b = v.filter(
                "bandpass",
                [500, 1400, 2450, 3500][i]! * c.size,
                [5, 9, 11, 12][i]!,
                v.gain([1.35, 1.6, 1.15, 0.65][i]!)
            );
            cords.connect(b);
            breath.connect(b);
            return b;
        });
        f[3]!.frequency.value = 3500 * c.size;
        const o1 = v.osc(this.voice, c.hz, t, end, cords),
            tune = [o1.detune];
        if (c.rough) {
            const sub = v.osc(this.voice, c.hz / 2, t, end, v.gain(c.rough * 0.5, cords));
            tune.push(sub.detune);
        }
        const vib = v.add(d.ac.createGain());
        vib.gain.value = 16;
        vib.connect(o1.detune);
        v.osc("sine", 5.2 * d.about(0.1), t, end, vib);
        v.noise(t, end, breath, true);
        v.noise(t, end, noise);
        let at = t,
            last = ph.find(p => !Number.isNaN(p.a))?.a ?? 0;
        const up = (o.up ?? 0) * 100;
        for (const p of tune) p.setValueAtTime(last * 100 + up, t);
        for (const [i, p] of ph.entries()) {
            const sec = p.sec / sp,
                vow = VOWEL[p.p],
                next = ph.slice(i).find(q => VOWEL[q.p]),
                shape = VOWEL[next?.p ?? "@"]!;
            // The mouth moves ahead of the sound.
            for (let k = 0; k < 3; k++)
                f[k]!.frequency.setTargetAtTime(
                    shape[k]! * c.size,
                    Math.max(t, at - 0.025),
                    i ? 0.02 : 0.001
                );
            if (!Number.isNaN(p.a)) {
                for (const q of tune) {
                    q.linearRampToValueAtTime(p.a * 100 + up, at + Math.min(0.03, sec / 3));
                    q.linearRampToValueAtTime(p.b * 100 + up, at + sec);
                }
                last = p.b;
            }
            const cg = cords.gain,
                bg = breath.gain,
                hg = hiss.gain;
            if (vow) {
                const a = vow[3];
                cg.setTargetAtTime(a * (1 - air) * 0.62, at, 0.014);
                bg.setTargetAtTime(a * (0.012 + air * air * 1.6 + air * 0.35), at, 0.014);
                hg.setTargetAtTime(0, at, 0.012);
                if (p.p === "r")
                    // Rolled with the tip of the tongue.
                    for (let q = 0; q < sec; q += 0.036) {
                        cg.setTargetAtTime(0.1, at + q, 0.004);
                        cg.setTargetAtTime(a * 0.6, at + q + 0.016, 0.005);
                    }
                d.mark("mouth", at, vow[4], { end: at + sec, who: w.id, round: vow[5] });
            } else {
                cg.setTargetAtTime("bdg".includes(p.p) ? 0.07 : 0, at, 0.009);
                bg.setTargetAtTime(p.p === "h" ? 0.95 : 0, at, 0.01);
                const z = NOISE[p.p],
                    b = BURST[p.p];
                if (z) {
                    noise.frequency.setValueAtTime(z[0], at);
                    noise.Q.setValueAtTime(z[1], at);
                    hg.setTargetAtTime(z[2] * 0.62, at, 0.022);
                    hg.setTargetAtTime(0, at + sec - 0.02, 0.016);
                    d.mark("mouth", at, 0.15, { end: at + sec, who: w.id, round: 0 });
                }
                if (b) {
                    const pop = at + sec;
                    noise.frequency.setValueAtTime(b[0], pop - 0.002);
                    noise.Q.setValueAtTime(b[1], pop - 0.002);
                    hg.setValueAtTime(b[2] * 0.75, pop);
                    hg.setTargetAtTime(0, pop + 0.004, 0.009);
                }
            }
            at += sec;
        }
        for (const g of [cords.gain, breath.gain]) g.setTargetAtTime(0, at - 0.012, 0.016);
        return at;
    }
    private laugh(w: Who, t: number, n: number, v = 0.7, vowel = "a", from = 7) {
        const s = Array.from(
            { length: n },
            (_, i) =>
                `h.05 ${vowel}.075/${(from - i * (from / n) * 1.4).toFixed(1)}>${(
                    from -
                    1.5 -
                    i * (from / n) * 1.4
                ).toFixed(1)}`
        ).join(" ");
        return this.say(s, w, t, { gain: v, whisper: 0.16 });
    }
    private claps(t: number, sec: number, v: number) {
        const d = this.d;
        for (let i = 0; i < sec * 20; i++) {
            const at = t + d.rnd() * sec,
                fade = 1 - ((at - t) / sec) ** 2 * 0.8,
                V = new Voice(d, { pan: d.rnd() * 1.4 - 0.7, far: 0.4 }, v * fade * d.about(0.3), 0.35),
                g = V.gain(0);
            pop(g.gain, at, 0.9, 0.001, 0.06);
            V.noise(at, at + 0.07, V.filter("bandpass", 1000 + d.rnd() * 900, 1.3, g));
        }
    }
    /** Dice made with the mouth: tongue clicks, pops and a whistle for glass. */
    hit(s: number, m: Material, o: HitOpts = {}) {
        if (s < 0.02 || this.d.live > 140) return;
        const d = this.d,
            k = clamp(s),
            t = o.at ?? d.now(),
            v = new Voice(
                d,
                o.place ?? HERE,
                0.95 * (o.gain ?? 1) * (0.1 + 0.9 * k ** 1.3),
                o.send ?? 0.2
            ),
            z = o.size ?? 1,
            [f, q, sec, tone, len] = {
                wood: [1250, 5, 0.045, 760, 0.07],
                bone: [2500, 3, 0.022, 1500, 0.025],
                leather: [780, 0.9, 0.07, 260, 0.08],
                glass: [3400, 8, 0.05, 1900, 0.28],
                metal: [3000, 1, 0.13, 900, 0.09]
            }[m] as [number, number, number, number, number];
        const g = v.gain(0),
            b = v.filter("bandpass", (f / z) * d.about(0.06) * mix(0.85, 1.15, k), q, g);
        pop(g.gain, t, 1.9, 0.001, sec * 1.6);
        v.noise(t, t + sec * 2, b);
        // The hollow of the mouth rings after the tongue lets go.
        const h = v.gain(0);
        pop(h.gain, t, m === "glass" ? 0.4 : 0.85, 0.002, len * 1.5);
        const osc = v.osc("sine", tone, t, t + len * 1.7, h);
        line(osc.frequency, t, [
            [0, (tone / z) * 0.72],
            [len * 0.35, tone / z],
            [len, (tone / z) * 0.9]
        ]);
        d.mark("hit", t, k);
    }
    toss(w: Who, r: Roll, plan: number[]) {
        const t = this.d.now(),
            land = plan.at(-1)!,
            k = r.before / 15;
        this.say("hopp", w, t + 0.01, { gain: w.me ? 0.5 : 0.62, up: k * 4, speed: 1.15 });
        if (r.before < 7) return;
        // Everybody breathes in, and holds it.
        const v = new Voice(this.d, HERE, 0.2 + k * 0.34, 0.35),
            g = v.gain(0),
            a = v.filter("bandpass", 900, 1.6, g),
            b = v.filter("bandpass", 1900, 2, g);
        line(g.gain, t + 0.1, [
            [0, 0],
            [land * 0.6, 1],
            [land * 0.72, 0]
        ]);
        line(a.frequency, t + 0.1, [
            [0, 620],
            [land * 0.6, 1300]
        ]);
        line(b.frequency, t + 0.1, [
            [0, 1500],
            [land * 0.6, 2700]
        ]);
        v.noise(t + 0.1, t + 0.1 + land * 0.75, a, true).connect(b);
        this.quiet(t + 0.1 + land * 0.55, 0.03);
    }
    settle(w: Who, r: Roll) {
        const d = this.d,
            t = d.now() + 0.03,
            step = 0.066;
        if (!r.counted) {
            // "Joeoeoe!" Three of them find a chord, by accident, and one of them giggles about it.
            const cast = this.trio(w);
            const root = 100 * 1.6;
            cast.forEach((c, i) => {
                const hz = root * semis([0, 4, 7][i]! + (CAST[c.look]!.hz > 170 ? 12 : 0));
                this.say("jo", c, t + i * 0.045, {
                    gain: 0.5,
                    up: 12 * Math.log2(hz / CAST[c.look]!.hz) - 7
                });
            });
            const g = this.any();
            if (g) this.laugh(g, t + 0.62, 2, 0.32, "i", 9);
            this.swellAfter(t + 0.5, r.total);
            d.mark("free", t);
            return 0.42;
        }
        if (r.bust) {
            // Nobody says anything. Then one small swallow.
            this.quiet(t - 0.03, 0.006);
            this.n = 0;
            this.say("g.05 u.07/-6>-9 k.05", w, t + 0.42, {
                gain: 0.5,
                place: { pan: w.place.pan * 0.5, far: 0 }
            });
            return 0.92;
        }
        // The table counts the pips along, climbing to where we are now.
        const n = r.total,
            base = this.note(0);
        const voices = this.others.length ? this.others : [w];
        for (let i = 1; i <= r.die; i++) {
            const at = t + (i - 1) * step,
                p = r.before + i,
                last = i === r.die;
            for (const [j, c] of [w, ...voices.filter(x => x.id !== w.id)].slice(0, 2).entries()) {
                const hz = CAST[c.look]!.hz,
                    oct = Math.round(Math.log2(hz / (base * 1.4)));
                const up = 12 * Math.log2((base * semis(p) * 2 ** oct) / hz);
                const vow = p < 5 ? "o" : p < 10 ? "ö" : "a";
                this.say(last ? `d.012 ${vow}.2/0>0` : `d.012 ${vow}.045/0`, c, at, {
                    gain: (0.66 + p * 0.014) * (j ? 0.65 : 1),
                    up,
                    speed: 1 / CAST[c.look]!.speed
                });
            }
        }
        this.n = n;
        const at = t + r.die * step;
        this.shape(at - step, n, 0.03);
        this.swell(at - step / 2, n, 0.06 + 0.4 * (n / 15) ** 1.4, 0.2 + n * 0.03);
        const who = this.any(w.id);
        if (who) {
            if (n >= 14) this.say("uiuiui", who, at + 0.3, { gain: 0.5, up: 2 });
            else if (r.before < 10 && n >= 10) this.say("na", who, at + 0.3, { gain: 0.42, up: 2 });
            else if (r.before >= 11) this.say("puh", w, at + 0.25, { gain: 0.42 });
        }
        this.nextMutter = at + 1.6;
        return r.die * step + 0.1;
    }
    private swellAfter(t: number, n: number) {
        glide(this.crowd.gain, this.rest(n), t, 0.3);
    }
    private trio(w: Who) {
        const l = this.others.filter(x => x.id !== w.id),
            out = [...l].slice(0, 3);
        while (out.length < 3)
            out.push({
                id: `x${out.length}`,
                me: false,
                look: 1 + out.length * 2,
                place: { pan: out.length * 0.4 - 0.4, far: 0.6 }
            });
        return out;
    }
    owe(w: Who, from: number, _lives: number) {
        const d = this.d,
            t = d.now() + 0.01,
            T = 1.0;
        // A tooth. Plink.
        this.hit(0.6, "glass", { at: t, place: w.place, size: 1.2 });
        // The whole choir slides down like a gramophone that nobody wound up...
        for (const o of this.pitches) {
            o.frequency.cancelScheduledValues(t);
            o.frequency.setTargetAtTime(this.note(from), t, 0.002);
            o.frequency.setTargetAtTime(this.note(-14), t + 0.12, T * 0.36);
        }
        this.forms.forEach((b, i) => glide(b.frequency, [300, 720, 2200][i]!, t + 0.25, 0.25));
        glide(this.tremble.gain, 0, t, 0.05);
        glide(this.crowd.gain, 0.16 + from * 0.008, t, 0.02);
        this.crowd.gain.setTargetAtTime(0, t + 0.42, 0.2);
        d.mark("slip", t, 1, { end: t + T });
        d.mark("crowd", t, 0.3, { end: t + T, round: 0 });
        // ...because somebody said shush.
        const who = this.any(w.id) ?? w;
        this.say("schsch", w.me ? { ...w, look: 0 } : w, t + 0.14, { gain: 0.72, speed: 0.95 });
        this.say("schsch", who, t + 0.34, { gain: 0.42, speed: 1.1 });
        // Silence, and the one who paid breathes out.
        this.say("h.06 a.12/2>1 h.2", w, t + T + 0.16, { gain: 0.4, whisper: 0.6, up: -2 });
        d.mark("slack", t + T);
        this.n = 0;
        this.shape(t + T + 0.5, 0, 0.05);
        this.nextMutter = t + T + 3;
        return T + 0.45;
    }
    turn(w: Who, why: "start" | "next" | "chosen") {
        const t = this.d.now() + 0.02;
        if (!w.me) {
            this.say(["mh", "mhm", "hm"][Math.floor(this.d.rnd() * 3)]!, w, t, {
                gain: 0.42,
                speed: 1.2,
                up: this.n * 0.3
            });
            return 0.12;
        }
        if (why === "chosen") return 0.05; // They have all just pointed at me.
        // Somebody next to me: "psst", "na?", "he", in turn and never twice in a row.
        const k = this.polite(),
            calls = ["psst", "na", "he", "hopp", "du"].filter(x => x !== this.lastWord),
            word = (this.lastWord = calls[Math.floor(this.d.rnd() * calls.length)]!),
            who = this.any() ?? w,
            place = { pan: clamp(who.place.pan, -0.35, 0.35), far: 0 };
        const end = this.say(word, who, t, { gain: 0.95 * k, place, send: 0.08 });
        // And the count, hummed once into my ear.
        if (this.n)
            this.say("m.05/0 m.2/0", w, end + 0.04, {
                gain: 0.75 * k,
                up: this.humUp(w),
                place: HERE,
                send: 0.1
            });
        return 0.2;
    }
    private humUp(w: Who) {
        const hz = CAST[w.look]!.hz;
        return 12 * Math.log2(this.note(this.n) / hz);
    }
    choose(from: Who, to: Who) {
        const t = this.d.now() + 0.02;
        // "Du!" A pause exactly long enough to look behind you. "I?!"
        this.say("du", from, t, { gain: 0.85, up: 2 });
        const back = t + 0.6;
        this.say("iii", to, back, { gain: to.me ? 0.62 : 0.7, up: 1 });
        const w = this.any(to.id);
        if (w && w.id !== from.id) this.laugh(w, back + 0.42, 3, 0.34, "e", 6);
        this.d.mark("slide", t, 1, { end: back, who: to.id });
        return 0.9;
    }
    die(w: Who, lives: number, alive: number) {
        const d = this.d,
            t = d.now() + 0.02,
            big = clamp((lives - 1) / 5),
            rest = this.others.filter(x => x.id !== w.id);
        this.n = 0;
        d.mark("snap", t, mix(0.5, 1, big), { who: w.id });
        this.hit(1, "leather", { at: t, size: 1.4, place: w.place });
        for (let i = 0; i < lives; i++) d.mark("chip", t + 0.3 + i * 0.16, 1, { who: w.id });
        if (lives <= 1) {
            // Nothing left to lose: one raspberry and a shrug.
            this.say("pff", w, t, { gain: 1 });
            this.swell(t + 0.02, 6, 0.16, 0.25);
            const r = rest[0];
            if (r) this.say("joeh", r, t + 0.5, { gain: 0.75 });
            this.shape(t + 0.9, 0, 0.1);
            return 1.05;
        }
        // The whole table: "OOOOH!", up and over the top. Higher and longer the more you threw away.
        this.shape(t, 9 + lives, 0.02);
        for (const o of this.pitches)
            o.frequency.setTargetAtTime(this.note(5), t + 0.25 + big * 0.35, 0.3);
        glide(this.crowd.gain, 0.4 + big * 1.0, t, 0.03);
        this.crowd.gain.setTargetAtTime(0, t + 0.35 + big * 0.6, 0.16);
        d.mark("crowd", t, 0.6, { end: t + 0.5 + big * 0.6, round: 12 });
        const wail = 0.35 + big * 0.95;
        this.say(`n.07/7 a.${Math.round(wail * 100)}/10>${-4 - Math.round(big * 6)} _.02`, w, t + 0.1, {
            gain: 0.85 + big * 0.45
        });
        // Jeers come from all sides, one after another.
        const calls = ["auweh", "oida", "nageh", "uiuiui"];
        rest.slice(0, 1 + Math.round(big * 3)).forEach((r, i) =>
            this.say(calls[i % 4]!, r, t + 0.62 + big * 0.2 + i * 0.21, { gain: 0.62 })
        );
        // And when it is quiet again, one person can't help it.
        const last = rest.at(-1);
        if (last && lives >= 4) this.laugh(last, t + 1.98, 3, 0.52, "i", 8);
        void alive;
        this.shape(t + 1.8, 0, 0.1);
        this.nextMutter = t + 4;
        return mix(1.15, 2.4, big);
    }
    win(w: Who) {
        const d = this.d,
            t = d.now() + 0.05;
        this.phase = "over";
        const crew = this.others.length ? this.others : this.trio(w);
        // Hoch! Hoch! Hoch! Third time everyone has found the note.
        for (let r = 0; r < 3; r++) {
            const at = t + r * 0.46;
            crew.slice(0, 5).forEach((c, i) =>
                this.say("hoch", c, at + d.rnd() * 0.03, {
                    gain: 0.42,
                    up:
                        12 *
                            Math.log2(
                                (146.83 * semis([0, 7, 4, 12, 16][i]! + r * 2)) / CAST[c.look]!.hz
                            ) -
                        (CAST[c.look]!.hz > 170 ? -7 : 5)
                })
            );
            this.shape(at, 7 + r * 2, 0.02);
            glide(this.crowd.gain, 0.24 + r * 0.07, at, 0.03);
            this.crowd.gain.setTargetAtTime(0.03, at + 0.28, 0.05);
            d.mark("crowd", at, 0.5, { end: at + 0.3, round: 12 });
        }
        this.claps(t + 1.2, 1.5, w.me ? 0.5 : 0.36);
        glide(this.crowd.gain, 0, t + 1.7, 0.15);
        const b = this.any(w.id);
        if (b) this.say("bravo", b, t + 1.5, { gain: 0.72 });
        this.say(w.me ? "h.04 a.1/5 h.05 a.4/9>3" : "h.05 a.12/3 h.05 a.3/6>2", w, t + 1.98, {
            gain: 0.6
        });
        d.mark("win", t + 0.92, 1, { who: w.id });
        this.shape(t + 2.6, 0, 0.1);
        return 2.4;
    }
    start(all: Who[]) {
        const t = this.d.now() + 0.05;
        this.phase = "playing";
        this.n = 0;
        this.others = all;
        all.slice(0, 5).forEach((w, i) =>
            this.say("servas", w, t + i * 0.23, { gain: 0.6, up: this.d.rnd() * 3 })
        );
        this.nextMutter = t + 4;
        return 1.2;
    }
    ready(w: Who, on: boolean) {
        this.say(on ? "mhm" : "mh", w, this.d.now() + 0.02, { gain: 0.6 });
    }
    join(w: Who) {
        this.say("servas", w, this.d.now() + 0.02, { gain: 0.5 });
    }
    nudge(level: number, others: Who[]) {
        const t = this.d.now() + 0.05,
            w = this.any() ?? others[0];
        if (!w) return;
        if (level === 1) this.say("ahem", w, t, { gain: 1 });
        else if (level === 2) this.say("nageh", w, t, { gain: 0.6 });
        else {
            // Somebody has fallen asleep.
            for (const dt of [0, 1.5]) {
                this.say("x.12 r.55/-9>-6 _.35 p.04 h.3 u.05/-8", w, t + dt, {
                    gain: 0.36,
                    whisper: 0.45,
                    speed: 0.9
                });
            }
        }
    }
}
