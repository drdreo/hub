/**
 * Holz und Darm: one string on an old table. A roll cranks the peg, one ratchet click per pip, and the string is one
 * semitone tighter per point. Under every pluck the slack open string sounds too, so what you hear is a distance, not a pitch.
 */
import {
    clamp,
    Desk,
    glide,
    HERE,
    knock,
    line,
    mix,
    pop,
    semis,
    string,
    Voice,
    type Place
} from "./desk.ts";
import { Take, type Phase, type Roll, type Who } from "./take.ts";

export const OPEN = 196;
export const pitch = (n: number) => OPEN * semis(n);
const CLICK = 0.052;

export class Holz extends Take {
    /** The instrument's box: everything stringy goes through it. */
    private box: GainNode;
    private bed: GainNode;
    private saws: OscillatorNode[] = [];
    private saw: GainNode;
    private rim: GainNode;
    private rims: OscillatorNode[] = [];
    private shake: OscillatorNode;
    private shakeDepth: GainNode;
    private nextCreak = 0;
    private lastTurn = -1;
    constructor(d: Desk) {
        super(d);
        const ac = d.ac,
            gain = (v: number, to: AudioNode | AudioParam) => {
                const g = ac.createGain();
                g.gain.value = v;
                g.connect(to as AudioNode);
                return g;
            };
        this.box = gain(1, bell(ac, 240, 2, 5, bell(ac, 610, 2.4, 4, bell(ac, 1450, 1.6, 3, d.mix))));
        // Two things that never quite stop once the count is up: a bowed hum in the string, and a finger on a glass rim.
        this.bed = gain(1, d.mix);
        const wet = gain(0.5, d.room);
        this.bed.connect(wet);
        const wob = gain(1, this.bed);
        this.shake = ac.createOscillator();
        this.shakeDepth = gain(0, wob.gain);
        this.shake.frequency.value = 5;
        this.shake.connect(this.shakeDepth);
        this.shake.start();
        this.saw = gain(0, wob);
        const f1 = bell(ac, 700, 1, 6, this.saw),
            lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1500;
        lp.connect(f1);
        for (const c of [-5, 4]) {
            const o = ac.createOscillator();
            o.type = "sawtooth";
            o.detune.value = c;
            o.frequency.value = OPEN;
            o.connect(lp);
            o.start();
            this.saws.push(o);
        }
        this.rim = gain(0, wob);
        for (const c of [-3, 5]) {
            const o = ac.createOscillator();
            o.detune.value = c;
            o.frequency.value = OPEN * 2;
            o.connect(this.rim);
            o.start();
            this.rims.push(o);
        }
    }
    /** How tight things feel, 0..1. */
    private tight(n = this.n) {
        return clamp(n / 15) ** 1.6;
    }
    private hum(t: number, n: number, tau = 0.12) {
        const k = this.tight(n);
        for (const o of this.saws) glide(o.frequency, pitch(n), t, 0.05);
        for (const o of this.rims) glide(o.frequency, pitch(n) * 2, t, 0.05);
        const saw = n > 0 ? 0.003 + k * 0.026 : 0,
            rim = n >= 10 ? 0.007 + (n - 10) * 0.0045 : 0;
        glide(this.saw.gain, saw, t, tau);
        glide(this.rim.gain, rim, t, rim ? tau * 3 : 0.02);
        // While someone thinks, it sinks into the background but never lets go.
        this.saw.gain.setTargetAtTime(saw * 0.45, t + 2.5, 2.5);
        this.rim.gain.setTargetAtTime(rim * 0.6, t + 3.5, 3);
        glide(this.shake.frequency, 3.5 + k * 5, t, 0.2);
        glide(this.shakeDepth.gain, n >= 10 ? 0.25 + (n - 10) * 0.09 : 0.1, t, 0.2);
    }
    set(n: number, phase: Phase) {
        this.n = n;
        this.phase = phase;
        this.hum(this.d.now(), phase === "playing" ? n : 0, 0.2);
    }
    tick(now: number) {
        // Old wood complains under tension.
        if (this.n < 8 || this.phase !== "playing" || now < this.nextCreak) return;
        this.creak(now + 0.05, 0.25 + this.tight() * 0.45, this.d.rnd() * 1.2 - 0.6);
        this.nextCreak = now + mix(5.5, 1.5, clamp((this.n - 8) / 7)) * this.d.about(0.4);
    }
    /** Stick and slip: a burst of tiny knocks that speeds up. */
    private creak(t: number, level: number, pan: number, sec = 0.3) {
        const d = this.d,
            v = new Voice(d, { pan, far: 0.3 }, level * 0.5, 0.4),
            a = v.filter("bandpass", 620 * d.about(0.2), 5, v.in),
            b = v.filter("bandpass", 1450 * d.about(0.15), 7, v.in),
            tick = d.keep("slip", () => d.fill(0.004, i => (i < 12 ? 1 - i / 6 : 0)));
        let at = 0,
            gap = 0.026;
        while (at < sec) {
            const g = v.gain(0.5 + d.rnd() * 0.5, a);
            g.connect(b);
            v.play(tick, t + at, g);
            at += gap * d.about(0.25);
            gap *= 0.94;
        }
    }
    private pluck(
        t: number,
        n: number,
        level: number,
        o: {
            sec?: number;
            pan?: number;
            far?: number;
            bright?: number;
            octave?: boolean;
            send?: number;
        } = {}
    ) {
        const d = this.d,
            bright = o.bright ?? 0.45 + this.tight(n) * 0.5,
            b = string(d, pitch(n) * (o.octave ? 2 : 1), o.sec ?? 1.5, bright, o.octave ? 0.5 : 0.17),
            v = new Voice(d, { pan: o.pan ?? 0, far: o.far ?? 0 }, level, o.send ?? 0.22, this.box),
            s = v.play(b, t, v.in);
        // A hard pluck starts a touch sharp and settles.
        line(s.playbackRate, t, [
            [0, 1.012],
            [0.12, 1]
        ]);
        d.mark("pluck", t, level, { round: n });
        return s;
    }
    toss(w: Who, r: Roll) {
        // A leather cup: three dull rattles and the rub of the throw.
        const d = this.d,
            t = d.now();
        [0, 0.055, 0.1].forEach((dt, i) => {
            knock(d, 0.34 + i * 0.05, "leather", { at: t + dt, place: w.place, gain: 0.7 });
            knock(d, 0.3, "bone", { at: t + dt + 0.012, place: w.place, gain: 0.55 });
        });
        const v = new Voice(d, w.place, 0.3 + r.power * 0.12, 0.3),
            g = v.gain(0),
            f = v.filter("bandpass", 700, 1.1, g);
        line(g.gain, t + 0.1, [
            [0, 0],
            [0.05, 1],
            [0.24, 0]
        ]);
        line(f.frequency, t + 0.1, [
            [0, 600],
            [0.2, 1900]
        ]);
        v.noise(t + 0.1, t + 0.36, f, true);
        if (r.before >= 10) this.creak(t + 0.12, 0.6, 0, 0.34);
    }
    settle(_w: Who, r: Roll) {
        const d = this.d,
            t = d.now() + 0.05;
        if (!r.counted) {
            // Free: no ratchet, just a flageolet and three glasses giving a wink.
            this.pluck(t, r.total, 0.55, { octave: true, sec: 1.6, bright: 0.8, send: 0.5 });
            this.pluck(t + 0.09, r.total + 7, 0.42, { octave: true, sec: 1.4, bright: 0.8, send: 0.5 });
            [0.05, 0.16, 0.27].forEach((dt, i) =>
                knock(d, 0.4, "glass", {
                    at: t + dt,
                    size: 1.12 - i * 0.14,
                    gain: 0.85,
                    place: { pan: i * 0.3 - 0.3, far: 0.3 }
                })
            );
            d.mark("free", t);
            return 0.42;
        }
        const top = r.total,
            v = new Voice(d, HERE, 0.5, 0.2, this.box),
            len = r.die * CLICK,
            s = v.play(string(d, pitch(r.before), 1.5, 0.55), t, v.in, 1, len + 0.12);
        s.playbackRate.setValueAtTime(1, t);
        for (let i = 1; i <= r.die; i++) {
            const at = t + i * CLICK,
                n = r.before + i,
                over = Math.max(0, n - 15);
            s.playbackRate.setTargetAtTime(semis(i), at - 0.01, 0.009);
            knock(d, 0.42 + n * 0.018, "wood", {
                at,
                size: 1.15 / semis(n * 0.7),
                gain: 0.85,
                send: 0.12,
                place: { pan: 0.3, far: 0 }
            });
            knock(d, 0.4 + n * 0.02, "bone", {
                at: at + 0.004,
                size: 1 / semis(n * 0.5),
                gain: 0.5,
                place: { pan: 0.3, far: 0 }
            });
            d.mark("crank", at, 1, { round: Math.min(16, n) });
            if (over) this.creak(at, 0.5 + over * 0.1, 0.2, 0.09);
        }
        if (r.bust) {
            // It holds. For a moment you think it might. No pluck, no answer.
            this.n = 0;
            const end = t + len + 0.1;
            glide(this.saw.gain, 0, end, 0.02);
            glide(this.rim.gain, 0, end, 0.02);
            line(v.in.gain, t, [
                [0, 0.5],
                [len, 0.5],
                [len + 0.11, 0]
            ]);
            this.creak(end + 0.16, 0.5, 0.25, 0.14);
            return len + 0.5;
        }
        this.n = top;
        line(v.in.gain, t, [
            [0, 0.5],
            [len, 0.42],
            [len + 0.1, 0]
        ]);
        const at = t + len + 0.03;
        this.pluck(at, 0, 0.26, { sec: 1.1, bright: 0.4, pan: -0.25 });
        this.pluck(at + 0.085, top, 0.62 + this.tight(top) * 0.25);
        this.hum(at + 0.1, top);
        this.nextCreak = Math.max(this.nextCreak, at + 0.9);
        // The first moment you may turn it down has its own sign: one glass, once.
        if (r.before < 10 && top >= 10)
            knock(d, 0.5, "glass", { at: at + 0.24, gain: 0.8, place: { pan: 0.35, far: 0.1 } });
        return len + 0.16;
    }
    owe(w: Who, from: number, lives: number) {
        const d = this.d,
            t = d.now() + 0.02,
            v = new Voice(d, HERE, 0.75, 0.3, this.box),
            flop = 0.95,
            s = v.play(string(d, pitch(from), 2.2, 0.75), t, v.in, 1, 1.5);
        // The life you pay: one bone chip, flat on the wood.
        knock(d, 0.62, "bone", { at: t, size: 1.3, place: w.place });
        knock(d, 0.5, "wood", { at: t + 0.004, place: w.place });
        this.n = 0;
        glide(this.bed.gain, 0, t, 0.12);
        // The peg slips: fast at first, then tooth by tooth, and the pitch slides with it.
        s.playbackRate.setValueAtTime(1, t);
        const low = semis(-from - 5);
        for (let i = 1; i <= 24; i++) {
            const k = i / 24,
                wob = 1 + Math.sin(k * 34) * 0.035 * k;
            s.playbackRate.linearRampToValueAtTime(
                low ** (1 - (1 - k) ** 1.7) * wob,
                t + 0.06 + k * flop
            );
        }
        line(v.in.gain, t, [
            [0, 0.8],
            [0.35, 0.7],
            [flop, 0.3],
            [flop + 0.25, 0]
        ]);
        let at = 0.05,
            gap = 0.019;
        while (at < flop) {
            const k = at / flop;
            knock(d, 0.5 - k * 0.12, "wood", {
                at: t + at,
                size: mix(0.72, 1.7, k),
                gain: 0.75 * (1 - k * 0.45),
                send: 0.1,
                place: { pan: 0.3, far: 0 }
            });
            d.mark("slip", t + at, 1 - k, { round: from * (1 - k) });
            at += gap;
            gap *= 1.135;
        }
        // Slack gut slaps the wood once, and then there is nothing.
        const end = t + flop + 0.13;
        knock(d, 0.5, "leather", { at: end, size: 0.8, gain: 0.7 });
        this.pluck(end, -7, 0.2, { sec: 0.5, bright: 0.05 });
        d.mark("slack", end);
        glide(this.bed.gain, 1, end + 1.2, 0.2);
        this.hum(end, 0, 0.03);
        void lives;
        return flop + 0.45;
    }
    turn(w: Who, why: "start" | "next" | "chosen") {
        const d = this.d,
            t = d.now() + 0.02;
        if (!w.me) {
            // Someone else's: one fingertip on the table, over there.
            knock(d, 0.56, "wood", { at: t, place: w.place, size: 0.8, gain: 1.15 });
            return 0.12;
        }
        // Mine: two knuckles, right in front of me, never the same pair twice, then the string says where we are.
        const k = this.polite();
        let pick = Math.floor(d.rnd() * 4);
        if (pick === this.lastTurn) pick = (pick + 1) % 4;
        this.lastTurn = pick;
        const gap = [0.105, 0.13, 0.09, 0.155][pick]!,
            size = [1.5, 1.35, 1.7, 1.45][pick]!,
            f = why === "chosen" ? 1.15 : 1;
        knock(d, 0.62 * f, "wood", { at: t, size, gain: k * 1.45, send: 0.14 });
        knock(d, 0.74 * f, "wood", { at: t + gap, size: size * 0.94, gain: k * 1.45, send: 0.14 });
        if (this.n > 0) {
            this.pluck(t + gap + 0.13, 0, 0.15 * k, { sec: 0.8, pan: -0.25, bright: 0.4 });
            this.pluck(t + gap + 0.21, this.n, 0.52 * k, { sec: 1.1 });
        } else this.pluck(t + gap + 0.13, 0, 0.42 * k, { sec: 0.8, bright: 0.4 });
        return 0.2;
    }
    choose(from: Who, to: Who) {
        const d = this.d,
            t = d.now() + 0.02,
            sec = 0.5,
            v = new Voice(d, HERE, 0.75, 0.3);
        // A glass is pushed across the table and stops in front of you.
        const g = v.gain(0),
            low = v.filter("bandpass", 480, 1.4, g),
            ring = v.filter("bandpass", 1900, 9, g);
        line(v.pan.pan, t, [
            [0, from.place.pan],
            [sec, to.place.pan]
        ]);
        line(g.gain, t, [
            [0, 0],
            [0.06, 0.75],
            [sec * 0.8, 1],
            [sec, 0]
        ]);
        line(ring.frequency, t, [
            [0, 1500],
            [sec, 2300]
        ]);
        const n = v.noise(t, t + sec, low, true);
        n.connect(ring);
        knock(d, 0.4, "leather", { at: t, place: from.place });
        const hit = to.me ? 0.85 : 0.5;
        knock(d, hit, "glass", { at: t + sec, place: to.place });
        knock(d, hit, "wood", { at: t + sec, place: to.place, size: 1.2 });
        if (to.me)
            knock(d, 0.6, "glass", { at: t + sec + 0.11, place: to.place, size: 0.84, gain: 0.8 });
        d.mark("slide", t, 1, { end: t + sec, who: to.id });
        return sec + 0.18;
    }
    die(w: Who, lives: number, alive: number) {
        const d = this.d,
            t = d.now() + 0.02,
            big = clamp((lives - 1) / 5),
            place: Place = { pan: w.place.pan * 0.6, far: w.place.far * 0.5 };
        this.n = 0;
        // Crack: the whip of the free end, then the body of the instrument takes the blow.
        const v = new Voice(d, place, mix(0.65, 1, big), 0.55),
            g = v.gain(0),
            f = v.filter("bandpass", 2600, 0.8, g);
        pop(g.gain, t, mix(1.3, 3.4, big), 0.001, mix(0.14, 0.34, big));
        line(f.frequency, t, [
            [0, 3800],
            [0.12, 900]
        ]);
        v.noise(t, t + 0.4, f);
        const whip = v.gain(0),
            soft = v.filter("lowpass", 3200, 0.7, whip);
        pop(whip.gain, t + 0.004, 0.4 + big * 0.35, 0.004, 0.42 + big * 0.3);
        const o = v.osc("triangle", 900, t, t + 0.9, soft);
        line(o.frequency, t, [
            [0, 700],
            [0.05, 2300],
            [0.2, 820],
            [0.5 + big * 0.35, 150]
        ]);
        const boom = v.gain(0);
        pop(boom.gain, t, 0.55 + big * 0.75, 0.003, 0.35 + big * 0.7);
        const lo = v.osc("sine", 150, t, t + 1.2, boom);
        line(lo.frequency, t, [
            [0, 190],
            [0.09, 88],
            [0.7, 58]
        ]);
        const mid = v.gain(0);
        pop(mid.gain, t, 0.35 + big * 0.5, 0.002, 0.2 + big * 0.35);
        line(v.osc("triangle", 420, t, t + 0.6, mid).frequency, t, [
            [0, 980],
            [0.25, 420]
        ]);
        this.pluck(t + 0.01, -9, 0.4 + big * 0.55, { sec: 1 + big, bright: 0.85, send: 0.5 });
        knock(d, 0.8 + big * 0.2, "wood", { at: t, size: 2.1, place, send: 0.5 });
        d.mark("snap", t, mix(0.5, 1, big), { who: w.id });
        // Then the lives you still had fall off the table, one at a time. This is the part that hurts.
        let at = 0.42;
        for (let i = 0; i < lives; i++) {
            const gap = mix(0.17, 0.27, i / 5);
            for (let b = 0; b < 3; b++) {
                const dt = at + [0, 0.07, 0.115][b]!;
                knock(d, (0.66 - b * 0.2) * d.about(0.08), "bone", {
                    at: t + dt,
                    size: 0.85 + i * 0.13,
                    place,
                    gain: 0.95,
                    send: 0.4
                });
                knock(d, 0.45 - b * 0.12, "wood", {
                    at: t + dt,
                    size: 0.9 + i * 0.13,
                    place,
                    gain: 0.7,
                    send: 0.4
                });
            }
            d.mark("chip", t + at, 1, { who: w.id });
            at += gap;
        }
        void alive;
        this.hum(t, 0, 0.02);
        return Math.min(2.4, at + 0.3);
    }
    win(w: Who) {
        // Three bars of a Laendler that knows it is showing off, and everyone's glass.
        const d = this.d,
            t = d.now() + 0.05,
            b = 0.2,
            tune: [number, number][] = [
                [0, 7],
                [1, 11],
                [2, 14],
                [3, 19],
                [4, 16],
                [5, 14],
                [6, 16],
                [7, 11],
                [8, 14],
                [9, 19]
            ];
        for (const beat of [0, 3, 6]) {
            this.pluck(t + beat * b, beat === 6 ? 2 : -5, 0.5, { pan: -0.3, bright: 0.4 });
            for (const k of [1, 2])
                [2, 7, 11].forEach((n, i) =>
                    this.pluck(
                        t + (beat + k) * b + i * 0.008,
                        n - (beat === 6 && i > 1 ? 2 : 0),
                        0.17,
                        { pan: -0.3, sec: 0.5 }
                    )
                );
        }
        for (const [k, n] of tune)
            this.pluck(t + k * b + (k % 3 === 1 ? 0.02 : 0), n, k === 9 ? 0.72 : 0.5, {
                pan: 0.15,
                bright: 0.75
            });
        [-5, 2, 7, 11].forEach((n, i) => this.pluck(t + 9 * b + i * 0.022, n, 0.4, { sec: 2.2 }));
        for (const [i, dt] of [0, 0.07, 0.19, 0.24].entries())
            knock(d, w.me ? 0.65 : 0.45, "glass", {
                at: t + 9 * b + 0.12 + dt,
                size: 1.2 - i * 0.11,
                place: { pan: i * 0.4 - 0.6, far: 0.3 }
            });
        d.mark("win", t + 9 * b, 1, { who: w.id });
        return 2.2;
    }
    start(all: Who[]) {
        const d = this.d,
            t = d.now() + 0.05;
        this.n = 0;
        // Everyone puts a glass down, somebody tunes up.
        all.forEach((w, i) =>
            knock(d, 0.4, "glass", {
                at: t + i * 0.07,
                place: w.place,
                size: 1.2 - i * 0.05,
                gain: 0.8
            })
        );
        const v = new Voice(d, HERE, 0.5, 0.3, this.box),
            s = v.play(string(d, OPEN, 1.5, 0.5), t + 0.32, v.in, 0.7, 0.9);
        line(s.playbackRate, t + 0.32, [
            [0, 0.68],
            [0.18, 0.7],
            [0.3, 0.92],
            [0.42, 0.9],
            [0.56, 1.02],
            [0.66, 1]
        ]);
        line(v.in.gain, t + 0.32, [
            [0, 0.5],
            [0.7, 0.4],
            [0.9, 0]
        ]);
        for (let i = 0; i < 6; i++)
            knock(d, 0.45, "wood", {
                at: t + 0.5 + i * 0.07,
                size: 1.2,
                gain: 0.6,
                place: { pan: 0.3, far: 0 }
            });
        [-12, 0, 7, 12].forEach((n, i) => this.pluck(t + 1.06 + i * 0.03, n, 0.42, { sec: 1.6 }));
        return 1.25;
    }
    nudge(level: number) {
        // Fingers drumming on the table. More fingers each time.
        const d = this.d,
            t = d.now() + 0.02;
        for (let r = 0; r < level; r++)
            for (let i = 0; i < 4; i++)
                knock(d, 0.3 + i * 0.07 + level * 0.03, "wood", {
                    at: t + r * 0.42 + i * 0.07,
                    size: 1.25 - i * 0.08,
                    gain: 0.9,
                    place: { pan: 0.25 - i * 0.05, far: 0 }
                });
    }
}

function bell(ac: BaseAudioContext, f: number, q: number, db: number, to: AudioNode) {
    const n = ac.createBiquadFilter();
    n.type = "peaking";
    n.frequency.value = f;
    n.Q.value = q;
    n.gain.value = db;
    n.connect(to);
    return n;
}
