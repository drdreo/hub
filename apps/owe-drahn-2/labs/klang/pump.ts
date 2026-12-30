/**
 * Pumpwerk: the count is a machine under pressure. One bar has sixteen steps and the count fills them from the left, so the
 * silence at the end of the bar is exactly the room you have left. Everything that happens, happens on the beat: even the
 * die is thrown so that it lands there.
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
    Voice,
    type HitOpts,
    type Material,
    type Place
} from "./desk.ts";
import { Take, type Phase, type Roll, type Who } from "./take.ts";

const D4 = 293.66,
    MINOR = [0, 2, 3, 5, 7, 8, 10];
/** Step n of D minor above D4. Count 7 is the octave, 14 is two. */
export const gauge = (n: number) => D4 * semis(12 * Math.floor(n / 7) + MINOR[((n % 7) + 7) % 7]!);
export const tempo = (n: number) => 100 + n * 2.8;
/** Four bars: Dm, Dm, Gm, A. [bass, fifth below, chord] in semitones from D. */
const BARS = [
    [0, -5, [0, 3, 7]],
    [0, -5, [0, 3, 7]],
    [5, 0, [5, 8, 12]],
    [7, 2, [7, 11, 14]]
] as [number, number, number[]][];
type Mode = "off" | "idle" | "play" | "hush" | "dead";

export class Pump extends Take {
    mode: Mode = "idle";
    private step = 0;
    private next = 0;
    private grid: { step: number; at: number }[] = [];
    /** Everything musical runs through here: a cutoff the count opens, a tape that can stop, a duck for the kick. */
    readonly music: GainNode;
    private cut: BiquadFilterNode;
    private tape: DelayNode;
    private duck: GainNode;
    private gate: GainNode;
    private wow: GainNode;
    private hiss: GainNode;
    private kettle: GainNode;
    private kettleTone: OscillatorNode;
    private boomAt = 0;
    private easy = 0;
    constructor(d: Desk) {
        super(d);
        const ac = d.ac,
            gain = (v: number, to: AudioNode | AudioParam) => {
                const g = ac.createGain();
                g.gain.value = v;
                g.connect(to as AudioNode);
                return g;
            },
            loop = (to: AudioNode) => {
                const s = ac.createBufferSource();
                s.buffer = d.white;
                s.loop = true;
                s.connect(to);
                s.start();
            },
            filt = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
                const n = ac.createBiquadFilter();
                n.type = type;
                n.frequency.value = f;
                n.Q.value = q;
                n.connect(to);
                return n;
            };
        this.gate = gain(1, d.mix);
        this.duck = gain(1, this.gate);
        this.cut = filt("lowpass", 900, 1.1, this.duck);
        this.tape = ac.createDelay(1);
        this.tape.connect(this.cut);
        this.music = gain(1, this.tape);
        const lfo = ac.createOscillator();
        lfo.frequency.value = 3.1;
        this.wow = gain(0, this.tape.delayTime);
        lfo.connect(this.wow);
        lfo.start();
        // Leaking steam and a kettle that is about to boil. Both sit outside the filter, they are the pressure itself.
        this.hiss = gain(0, this.duck);
        loop(filt("bandpass", 3600, 0.6, this.hiss));
        this.kettle = gain(0, this.duck);
        const breath = filt("bandpass", 1500, 14, this.kettle);
        loop(breath);
        this.kettleTone = ac.createOscillator();
        this.kettleTone.frequency.value = 1300;
        this.kettleTone.connect(gain(0.4, this.kettle));
        this.kettleTone.start();
        this.next = d.now() + 0.1;
    }
    private get beat() {
        return 60 / tempo(this.n);
    }
    private pressure(t: number, n: number) {
        const k = n / 15;
        glide(this.cut.frequency, 700 * 2 ** (k * 4), t, 0.09);
        glide(this.hiss.gain, n > 2 ? 0.004 + 0.05 * k ** 2.4 : 0, t, 0.2);
        glide(this.kettle.gain, n >= 12 ? 0.012 + (n - 12) * 0.011 : 0, t, 0.3);
        glide(this.kettleTone.frequency, 900 + n * 42, t, 0.3);
        glide(this.wow.gain, n >= 12 ? 0.0006 * (n - 11) : 0, t, 0.2);
    }
    set(n: number, phase: Phase) {
        const t = this.d.now();
        this.n = n;
        this.phase = phase;
        const want: Mode = phase === "playing" ? "play" : "idle";
        if (this.mode !== want) this.restart(t + 0.08, want);
        this.pressure(t, phase === "playing" ? n : 0);
    }
    private restart(at: number, mode: Mode) {
        this.mode = mode;
        this.step = 0;
        this.next = at;
        this.grid = [];
        glide(this.gate.gain, mode === "idle" ? 0.4 : 1, at - 0.02, 0.008);
    }
    private wake(at: number) {
        if (this.mode === "play") return;
        this.restart(at, "play");
        this.pressure(at, this.n);
    }
    /** First grid point at or after `t` that is a multiple of `div` sixteenths. */
    private on(t: number, div: number) {
        for (const g of this.grid) if (g.at >= t && g.step % div === 0) return g.at;
        const s16 = this.beat / 4;
        let step = this.step,
            at = this.next;
        while (at < t || step % div) {
            step++;
            at += s16;
        }
        return at;
    }
    tick(now: number) {
        if (this.mode === "off" || this.mode === "dead") return;
        // After a freeze, start on a fresh bar instead of catching up in a machine-gun burst.
        if (this.next < now - 0.3) {
            this.step = 0;
            this.next = now + 0.06;
        }
        while (this.next < now + 0.14) {
            this.grid.push({ step: this.step, at: this.next });
            if (this.grid.length > 24) this.grid.shift();
            this.sound(this.step, this.next);
            this.next += this.beat / 4;
            this.step++;
        }
    }

    // ---- the band ----------------------------------------------------------------------------------------------------
    private kick(t: number, v = 1, dry = false) {
        const V = new Voice(this.d, HERE, v, 0.05, dry ? this.d.mix : this.gate),
            a = V.gain(0),
            b = V.gain(0);
        pop(a.gain, t, 0.6, 0.002, 0.3);
        line(V.osc("sine", 60, t, t + 0.36, a).frequency, t, [
            [0, 165],
            [0.05, 74],
            [0.3, 47]
        ]);
        // Two short knocks higher up, so that a phone hears a kick as well.
        pop(b.gain, t, 0.62, 0.001, 0.075);
        line(V.osc("triangle", 500, t, t + 0.09, b).frequency, t, [
            [0, 900],
            [0.05, 260]
        ]);
        this.d.mark("kick", t, v);
        if (!dry) {
            glide(this.duck.gain, 0.5, t, 0.004);
            this.duck.gain.setTargetAtTime(1, t + 0.05, 0.07);
        }
    }
    private valve(t: number, v: number, sec = 0.05, f = 6200, pan = 0) {
        const V = new Voice(this.d, { pan, far: 0 }, v, 0.05, this.duck),
            g = V.gain(0);
        pop(g.gain, t, 0.5, 0.002, sec);
        V.noise(t, t + sec + 0.02, V.filter("bandpass", f, 0.9, g));
    }
    private clap(t: number, v: number) {
        const V = new Voice(this.d, HERE, v, 0.3, this.duck),
            g = V.gain(0),
            f = V.filter("bandpass", 1350, 1.1, g);
        for (const dt of [0, 0.011, 0.023]) {
            g.gain.setValueAtTime(0.9, t + dt);
            g.gain.setTargetAtTime(0.1, t + dt, 0.004);
        }
        g.gain.setTargetAtTime(0, t + 0.03, 0.035);
        V.noise(t, t + 0.25, f);
    }
    /** A tuba that had a good lunch. */
    private tuba(
        t: number,
        semi: number,
        sec: number,
        v: number,
        to: AudioNode = this.music,
        bend = 0
    ) {
        const f = 73.42 * semis(semi),
            V = new Voice(this.d, HERE, v, 0.06, to),
            g = V.gain(0),
            lp = V.filter("lowpass", 300, 2, V.filter("highpass", 95, 0.7, V.gain(0.7, g))),
            horn = V.filter("bandpass", 760, 1.6, V.gain(1.5, g));
        line(g.gain, t, [
            [0, 0],
            [0.025, 0.55],
            [sec * 0.7, 0.42],
            [sec, 0]
        ]);
        line(lp.frequency, t, [
            [0, 260],
            [0.05, 1050],
            [sec, 340]
        ]);
        for (const [type, c, l] of [
            ["sawtooth", 0, 0.6],
            ["square", 6, 0.35]
        ] as const) {
            const o = V.osc(type, f, t, t + sec + 0.02, V.gain(l, lp));
            o.connect(horn);
            line(o.detune, t, [
                [0, c - 170],
                [0.045, c],
                [sec * 0.6, c],
                [sec, c + bend * 100]
            ]);
        }
        this.d.mark("tuba", t, v);
    }
    private box(
        t: number,
        chord: number[],
        sec: number,
        v: number,
        to: AudioNode = this.music,
        up = 12
    ) {
        const V = new Voice(this.d, { pan: -0.25, far: 0 }, v, 0.15, to),
            g = V.gain(0),
            f = V.filter("highpass", 330, 0.6, V.filter("lowpass", 3400, 0.7, g));
        line(g.gain, t, [
            [0, 0],
            [0.012, 0.2],
            [sec * 0.75, 0.16],
            [sec, 0]
        ]);
        // Musette tuning: every reed has a neighbour that disagrees.
        for (const s of chord)
            for (const c of [-9, 8])
                V.osc("sawtooth", 146.83 * semis(s + up + c / 100), t, t + sec + 0.02, V.gain(0.42, f));
        this.d.mark("box", t, v);
    }
    /** One filled step of the bar. The last one rings: it is the count. */
    private cell(t: number, i: number, n: number, v = 1, to: AudioNode = this.duck) {
        const last = i === n,
            f = gauge(i),
            sec = last ? 0.24 : 0.065,
            V = new Voice(
                this.d,
                { pan: mix(-0.45, 0.45, i / 15), far: 0 },
                v * (last ? 0.46 : 0.24 + 0.006 * i),
                last ? 0.3 : 0.08,
                to
            ),
            g = V.gain(0);
        pop(g.gain, t, 1, 0.002, sec * 1.7);
        V.osc("triangle", f, t, t + sec * 1.8, g);
        const h = V.gain(0);
        pop(h.gain, t, last ? 0.4 : 0.55, 0.001, 0.05);
        V.osc("sine", f * 2.76, t, t + 0.07, h);
        this.d.mark("cell", t, last ? 1 : 0.5, { round: i });
    }
    private sound(step: number, t0: number) {
        const n = this.n,
            s = step % 16,
            bar = BARS[Math.floor(step / 16) % 4]!,
            wild = n >= 13 && this.mode === "play" ? n - 12 : 0,
            // Swing on the off sixteenths; over 13 the machine loses its footing.
            t =
                t0 +
                (s % 2 ? this.beat * 0.035 : 0) +
                (wild && s % 4 ? this.d.rnd() * 0.009 * wild : 0),
            half = this.easy > 0;
        this.d.mark("step", t0, 1, { round: s });
        if (this.mode === "hush") {
            // One kick a bar and nobody breathes.
            if (s === 0) this.kick(t, 0.8);
            return;
        }
        if (this.mode === "idle") {
            if (s === 0 || s === 8) this.kick(t, 0.5);
            if (s === 4 || s === 12) this.valve(t, 0.5, 0.12, 4200);
            if (s === 14) this.tuba(t, -5, 0.12, 0.3);
            return;
        }
        if (half) this.easy--;
        // Always: the piston, and the bar filling up.
        if (s % 8 === 0 || (n >= 4 && !half && s % 4 === 0)) this.kick(t, 0.72 + n * 0.012);
        if (s >= 1 && s <= n) this.cell(t, s, n);
        if (n === 0 && s === 0) this.cell(t, 0, 0, 0.8);
        if (n >= 2 && s % 4 === 2) this.valve(t, 0.3 + n * 0.014, n >= 8 && s % 8 === 6 ? 0.16 : 0.05);
        if (n >= 3 && s % 8 === 0) this.tuba(t, s ? bar[1] : bar[0], this.beat * 0.62, 0.5 + n * 0.008);
        if (n >= 6 && !half && s % 4 === 2) this.box(t, bar[2], 0.09, 0.6 + n * 0.014);
        if (n >= 8 && !half && s % 8 === 4) this.clap(t, 0.5 + n * 0.014);
        if (n >= 9 && !half && s % 2)
            this.valve(t, 0.2 + n * 0.01, 0.03, 8200, s % 4 === 1 ? 0.4 : -0.4);
        if (n >= 9 && !half && s === 14) this.tuba(t, bar[0] - 2, this.beat * 0.2, 0.5, this.music, 3);
        if (n >= 11 && !half && (s === 3 || s === 11)) this.tuba(t, bar[0] + 12, this.beat * 0.2, 0.4);
        if (wild && !half) {
            // Rivets go. Hiccups, bubbles, a clap that comes twice.
            if (this.d.rnd() < 0.1 * wild) this.bubble(t + this.d.rnd() * 0.05, 0.5 + wild * 0.1);
            if (s % 4 === 3 && this.d.rnd() < 0.16 * wild) this.kick(t + this.beat / 8, 0.4);
            if (s === 15 && this.d.rnd() < 0.4) this.clap(t + this.beat / 8, 0.5);
        }
    }
    private bubble(t: number, v: number) {
        const V = new Voice(
                this.d,
                { pan: this.d.rnd() * 1.4 - 0.7, far: 0.2 },
                v * 0.3,
                0.3,
                this.duck
            ),
            g = V.gain(0),
            f = 420 + this.d.rnd() * 900;
        pop(g.gain, t, 1, 0.004, 0.11);
        line(V.osc("sine", f, t, t + 0.12, g).frequency, t, [
            [0, f],
            [0.08, f * 2.1]
        ]);
    }
    /** A whistle on the boiler: two notes, a wooden "toot". */
    private toot(t: number, f: number, sec: number, v: number, at: Place = HERE) {
        const V = new Voice(this.d, at, v, 0.25),
            g = V.gain(0),
            lp = V.filter("lowpass", 3000, 0.7, g);
        line(g.gain, t, [
            [0, 0],
            [0.012, 0.3],
            [sec * 0.8, 0.24],
            [sec, 0]
        ]);
        for (const [r, l] of [
            [1, 0.8],
            [1.26, 0.55],
            [1.5, 0.45],
            [2, 0.18]
        ] as const) {
            const o = V.osc("triangle", f * r, t, t + sec + 0.02, V.gain(l, lp));
            line(o.detune, t, [
                [0, -90],
                [0.03, 0],
                [sec, -30]
            ]);
        }
        V.noise(t, t + sec, V.gain(0.16, V.filter("bandpass", f * 2, 2, g)));
    }
    private steam(
        t: number,
        sec: number,
        v: number,
        from: number,
        to: number,
        at: Place = HERE,
        dest: AudioNode = this.d.mix
    ) {
        const V = new Voice(this.d, at, v, 0.3, dest),
            g = V.gain(0),
            f = V.filter("bandpass", from, 0.8, g);
        line(g.gain, t, [
            [0, 0],
            [Math.min(0.02, sec / 4), 0.6],
            [sec * 0.4, 0.34],
            [sec, 0]
        ]);
        f.frequency.setValueAtTime(from, t);
        f.frequency.exponentialRampToValueAtTime(to, t + sec);
        V.noise(t, t + sec + 0.02, f);
        return V;
    }

    // ---- the game ----------------------------------------------------------------------------------------------------
    /** Lands on a beat, with the bounces on the sixteenths before it. */
    plan(_power: number) {
        const now = this.d.now();
        if (this.mode !== "play") this.wake(now + 0.05);
        const s16 = this.beat / 4,
            land = this.on(now + 0.56, 4) - now;
        const first = land - 3 * s16 > 0.2 ? [land - 3 * s16] : [];
        return [...first, land - s16 * (first.length ? 1 : 2), land];
    }
    hit(s: number, m: Material, o: HitOpts = {}) {
        if (s < 0.02 || this.d.live > 140) return;
        // Whatever it hits, the machine answers with a tuned pipe: now, and once more on the next sixteenth.
        const t = o.at ?? this.d.now();
        knock(this.d, s, m === "wood" ? "metal" : m, { ...o, at: t, send: 0.12 });
        knock(this.d, s * 0.7, "bone", { ...o, at: t, gain: 0.8 });
        const echo = this.mode === "play" ? this.on(t + 0.04, 1) : t + 0.12;
        if (s > 0.25 && this.mode !== "dead")
            knock(this.d, s * 0.42, "metal", { ...o, at: echo, size: 0.75 });
        this.d.mark("hit", t, s);
    }
    toss(w: Who, r: Roll, plan: number[]) {
        const t = this.d.now(),
            land = plan.at(-1)!;
        // The pump sucks air until the die is down.
        this.steam(t, 0.13, 0.5 + r.power * 0.3, 1400, 4200, w.place);
        const V = new Voice(this.d, HERE, 0.16 + r.before * 0.014, 0.2),
            g = V.gain(0),
            f = V.filter("bandpass", 500, 2.2, g);
        line(g.gain, t, [
            [0, 0],
            [land * 0.5, 0.25],
            [land - 0.03, 1],
            [land, 0]
        ]);
        f.frequency.setValueAtTime(420, t);
        f.frequency.exponentialRampToValueAtTime(1500 + r.before * 170, t + land);
        V.noise(t, t + land + 0.01, f);
        if (r.bust) {
            // It is decided the moment it lands: the whole works cut out on the beat.
            glide(this.gate.gain, 0, t + land + 0.004, 0.006);
        }
    }
    settle(_w: Who, r: Roll) {
        const d = this.d,
            now = d.now(),
            t = Math.max(now + 0.01, this.mode === "play" ? this.lately(now) : now),
            s32 = this.beat / 8;
        if (r.bust) {
            this.mode = "dead";
            glide(this.gate.gain, 0, now, 0.006);
            this.kick(now + 0.005, 1, true);
            // A held beat with nothing in it but a gauge needle hitting the pin.
            knock(d, 0.5, "metal", { at: now + this.beat * 1.0, size: 0.6, gain: 0.7 });
            this.boomAt = now + this.beat * 2;
            this.n = 0;
            return this.beat * 2 - 0.08;
        }
        if (!r.counted) {
            // A three is a triplet, in major. The machine takes its hat off.
            const tr = this.beat / 3;
            [
                [0, 4, 7],
                [4, 7, 12],
                [7, 12, 16]
            ].forEach((c, i) => this.box(t + i * tr, c, i === 2 ? 0.3 : 0.13, 1, d.mix, 12));
            knock(d, 0.55, "glass", { at: t + 2 * tr, size: 0.9 });
            this.easy = 16;
            d.mark("free", t);
            return 0.4;
        }
        this.kick(t, 0.9, true);
        // One quick step per pip, from where we were to where we are. The last one stays.
        for (let i = 1; i <= r.die; i++)
            this.cell(t + i * s32, r.before + i, r.total, i === r.die ? 1.5 : 1.7, d.mix);
        this.n = r.total;
        this.pressure(t, r.total);
        if (r.before < 10 && r.total >= 10)
            this.toot(this.on(t + r.die * s32 + 0.05, 2), 587, 0.09, 0.4, { pan: 0.4, far: 0.4 });
        return Math.min(0.5, r.die * s32 + 0.08);
    }
    /** The grid point that has just passed, or now. */
    private lately(now: number) {
        const g = this.grid.findLast(x => x.at <= now + 0.03 && x.step % 2 === 0);
        return g && now - g.at < 0.05 ? g.at : now;
    }
    owe(w: Who, _from: number, _lives: number) {
        const d = this.d,
            t = d.now() + 0.01,
            T = 0.95;
        // Somebody pulls the plug. The tape runs out: speed falls from 1 to 0, so the delay grows with the square of time.
        const p = this.tape.delayTime;
        glide(this.wow.gain, 0, t, 0.01);
        p.cancelScheduledValues(t);
        p.setValueAtTime(0, t);
        const n = 24;
        for (let i = 1; i <= n; i++) p.linearRampToValueAtTime((T / 2) * (i / n) ** 2, t + (T * i) / n);
        p.setValueAtTime(T / 2, t + T + 0.1);
        p.linearRampToValueAtTime(0, t + T + 0.12);
        // Feed the tape something worth stopping: one fat chord, held.
        this.tuba(t, 0, T * 0.62, 0.95);
        this.box(t, [0, 3, 7, 12], T * 0.62, 0.95);
        knock(d, 0.8, "metal", { at: t, size: 1.6, place: w.place });
        this.steam(t + 0.05, T, 0.42, 5200, 420);
        glide(this.cut.frequency, 420, t + 0.12, 0.3);
        glide(this.hiss.gain, 0, t, 0.05);
        glide(this.kettle.gain, 0, t, 0.05);
        glide(this.kettleTone.frequency, 300, t, 0.2);
        glide(this.gate.gain, 0, t + T - 0.12, 0.05);
        this.n = 0;
        this.mode = "hush";
        this.step = 0;
        this.grid = [];
        // One kick, then a breath that nobody lets go of.
        const at = t + T + 0.28;
        this.next = at;
        glide(this.gate.gain, 1, at - 0.03, 0.006);
        const V = new Voice(d, HERE, 0.3, 0.2),
            g = V.gain(0),
            f = V.filter("bandpass", 900, 1.2, g);
        line(g.gain, at + 0.1, [
            [0, 0],
            [0.34, 0.75],
            [0.42, 0]
        ]);
        line(f.frequency, at + 0.1, [
            [0, 700],
            [0.4, 2100]
        ]);
        V.noise(at + 0.1, at + 0.55, f, true);
        d.mark("slip", t, 1, { end: t + T });
        d.mark("slack", at);
        return T + 0.45;
    }
    turn(w: Who, why: "start" | "next" | "chosen") {
        const t = this.d.now();
        this.wake(t + 0.04);
        if (!w.me) {
            const at = this.on(t + 0.02, 2);
            knock(this.d, 0.6, "metal", { at, place: w.place, size: 1.15 });
            this.steam(at, 0.11, 0.42, 2400, 4200, w.place);
            return 0.1;
        }
        // Two toots from the boiler on the off-beat, then the count once more, closer.
        const k = this.polite() * (why === "chosen" ? 1.15 : 1),
            at = this.on(t + 0.03, 2),
            e = this.beat / 2;
        // The band makes room for it.
        glide(this.gate.gain, 0.3, at - 0.02, 0.012);
        this.gate.gain.setTargetAtTime(1, at + e * 1.6, 0.08);
        this.toot(at, 440, e * 0.38, 0.62 * k);
        this.toot(at + e / 2, 587.3, e * 0.75, 0.7 * k);
        if (this.n) this.cell(at + e * 1.5, this.n, this.n, 1.2 * k, this.d.mix);
        return 0.18;
    }
    choose(from: Who, to: Who) {
        const d = this.d,
            t = d.now();
        // Pneumatic post: the turn is shot through a tube to your seat.
        this.wake(t + 0.02);
        const at = Math.max(t + 0.3, this.on(t + 0.3, 2)),
            len = at - t;
        const V = this.steam(t, len, 0.75, 600, 3400, HERE);
        line(V.pan.pan, t, [
            [0, from.place.pan],
            [len, to.place.pan]
        ]);
        const tube = new Voice(d, HERE, 0.4, 0.3),
            g = tube.gain(0);
        line(g.gain, t, [
            [0, 0],
            [0.04, 0.5],
            [len - 0.02, 0.7],
            [len, 0]
        ]);
        line(tube.pan.pan, t, [
            [0, from.place.pan],
            [len, to.place.pan]
        ]);
        line(tube.osc("triangle", 200, t, at, g).frequency, t, [
            [0, 180],
            [len, 720]
        ]);
        knock(d, to.me ? 1 : 0.65, "metal", { at, place: to.place, size: 1.5 });
        knock(d, to.me ? 0.9 : 0.6, "leather", { at, place: to.place, size: 0.9 });
        this.d.mark("slide", t, 1, { end: at, who: to.id });
        return len + 0.1;
    }
    die(w: Who, lives: number, _alive: number) {
        const d = this.d,
            now = d.now(),
            t = this.boomAt > now ? this.boomAt : now + 0.02,
            big = clamp((lives - 1) / 5),
            e = 0.21;
        this.mode = "dead";
        // The boiler goes, on the beat.
        const V = new Voice(d, { pan: w.place.pan * 0.4, far: 0 }, mix(0.42, 1, big), 0.4),
            a = V.gain(0),
            m = V.gain(0);
        pop(a.gain, t, 1, 0.003, 0.5 + big * 0.9);
        line(V.osc("sine", 90, t, t + 1.5, a).frequency, t, [
            [0, 210],
            [0.08, 82],
            [1, 38]
        ]);
        pop(m.gain, t, 0.6 + big * 1.1, 0.002, 0.22 + big * 0.5);
        line(V.osc("sawtooth", 200, t, t + 0.7, V.filter("lowpass", 2400, 1, m)).frequency, t, [
            [0, 760],
            [0.45 + big * 0.2, 110]
        ]);
        this.steam(t, 0.7 + big * 1.1, mix(0.42, 1.05, big), 5200, 420);
        knock(d, 1, "metal", { at: t, size: 2.2, send: 0.6 });
        d.mark("snap", t, mix(0.5, 1, big), { who: w.id });
        // Then a tuba counts the lives you never got to use, each a step lower and more disappointed.
        const fall = [7, 5, 3, 2, 0, -2].slice(-lives);
        fall.forEach((s, i) => {
            const last = i === fall.length - 1,
                at = t + 0.45 + i * e;
            this.tuba(at, s + 12, last ? 0.62 : e * 0.86, 0.95, d.mix, last ? -3.5 : -0.6);
            knock(d, 0.45, "metal", { at, size: 1 + i * 0.12, place: w.place, gain: 0.6 });
            d.mark("chip", at, 1, { who: w.id });
        });
        this.n = 0;
        this.pressure(t, 0);
        return Math.min(2.5, t - now + 0.45 + lives * e + 0.35);
    }
    win(w: Who) {
        const d = this.d,
            t = d.now() + 0.06,
            b = 0.19,
            v = w.me ? 1 : 0.8;
        this.mode = "off";
        glide(this.gate.gain, 0, t - 0.05, 0.02);
        // The works band switches to three-four time and plays itself out in major.
        for (let i = 0; i < 9; i++) {
            const at = t + i * b;
            if (i % 3 === 0) {
                this.kick(at, 0.75 * v, true);
                this.tuba(at, [0, 7, 0][i / 3]!, b * 1.3, 0.8 * v, d.mix);
            } else this.box(at, i < 3 || i > 5 ? [4, 7, 12] : [4, 7, 13 - 3], 0.1, 0.8 * v, d.mix);
        }
        [12, 16, 19, 24, 19, 21, 23].forEach((s, i) =>
            this.toot(
                t + [0, 1, 2, 3, 5, 6, 7.5][i]! * b,
                146.83 * semis(s),
                b * (i === 3 ? 1.7 : 0.8),
                0.5 * v
            )
        );
        const end = t + 9 * b;
        this.kick(end, 1, true);
        this.box(end, [0, 4, 7, 12], 0.5, 1.1 * v, d.mix);
        this.tuba(end, 0, 0.5, 0.95 * v, d.mix);
        this.toot(end, 587.3, 0.5, 0.65 * v);
        this.steam(end + 0.5, 0.4, 0.35, 5000, 1500);
        d.mark("win", end, 1, { who: w.id });
        return 2.4;
    }
    start(all: Who[]) {
        const d = this.d,
            t = d.now() + 0.05;
        this.n = 0;
        this.mode = "off";
        glide(this.gate.gain, 0, t, 0.03);
        // Valves open round the table, the flywheel catches, off we go.
        all.forEach((w, i) => this.steam(t + i * 0.09, 0.14, 0.55, 2600 + i * 350, 5200, w.place));
        const gap = [0, 0.3, 0.54, 0.74, 0.91, 1.06];
        gap.forEach((dt, i) => {
            this.kick(t + 0.1 + dt, 0.5 + i * 0.07, true);
            this.tuba(t + 0.1 + dt, -12 + i * 2.4, 0.12, 0.6, d.mix);
        });
        this.restart(t + 1.3, "play");
        glide(this.gate.gain, 1, t + 1.25, 0.01);
        this.pressure(t, 0);
        return 1.2;
    }
    ready(w: Who, on: boolean) {
        const t = this.on(this.d.now() + 0.02, 2);
        this.toot(t, on ? 587 : 440, 0.09, 0.4, w.place);
    }
    nudge(level: number) {
        const t = this.on(this.d.now() + 0.03, 4);
        for (let i = 0; i < level; i++)
            this.toot(t + i * this.beat * 0.5, 370, 0.07, 0.36 + level * 0.06);
    }
}
