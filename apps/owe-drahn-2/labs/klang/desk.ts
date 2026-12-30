/** The mixing desk: one master chain with a limiter, short-lived voices that clean up after themselves, and generated sound. */

export type Material = "wood" | "bone" | "leather" | "glass" | "metal";
/** Where a sound sits. pan -1..1, far 0 (in my hand) .. 1 (across the table). */
export interface Place {
    pan: number;
    far: number;
}
export const HERE: Place = { pan: 0, far: 0 };
/** Something the eye may show. Written by the same code that schedules the sound, so picture and sound cannot drift. */
export interface Mark {
    at: number;
    end: number;
    kind: string;
    v: number;
    who?: string;
    round?: number;
}

export const semis = (n: number) => 2 ** (n / 12);
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Straight lines through [offset, value] points. */
export function line(p: AudioParam, t: number, pts: [number, number][]) {
    p.setValueAtTime(pts[0]![1], t + pts[0]![0]);
    for (const [dt, v] of pts.slice(1)) p.linearRampToValueAtTime(v, t + dt);
}
/** Attack, then a natural decay that has dropped 60 dB after `d` seconds. */
export function pop(p: AudioParam, t: number, peak: number, a: number, d: number) {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.setTargetAtTime(0, t + a, d / 6.9);
}
/** Move a long-lived knob. Only ever used on knobs that never see another kind of automation. */
export function glide(p: AudioParam, v: number, t: number, tau: number) {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, tau);
}

/** Straight up to the knee, then bends towards the ceiling. Accepts input up to +-2. */
function ceilingCurve(knee = 0.6, ceil = 0.86) {
    const n = 4097,
        c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 4 - 2,
            a = Math.abs(x);
        c[i] =
            Math.sign(x) *
            (a < knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)));
    }
    return c;
}

export interface RoomShape {
    /** seconds */ len: number;
    /** 0..1 */ bright: number;
    /** first echoes in ms */ early: number[];
    wet: number;
}

export class Desk {
    readonly mix: GainNode;
    readonly room: GainNode;
    readonly wet: GainNode;
    readonly volume: GainNode;
    readonly meter: AnalyserNode;
    readonly marks: Mark[] = [];
    readonly white: AudioBuffer;
    readonly pink: AudioBuffer;
    /** Voices sounding or scheduled. Must fall back to 0 in silence. */
    live = 0;
    private cache = new Map<string, AudioBuffer>();
    private x = 1234567;
    constructor(
        readonly ac: BaseAudioContext,
        shape: RoomShape,
        private clock?: () => number
    ) {
        const g = (v: number) => {
            const n = ac.createGain();
            n.gain.value = v;
            return n;
        };
        this.mix = g(1);
        const into = g(0.68);
        this.room = g(1);
        this.wet = g(shape.wet);
        const low = ac.createBiquadFilter(),
            limit = ac.createDynamicsCompressor(),
            trim = g(0.5 * 0.92),
            clip = ac.createWaveShaper();
        low.type = "highpass";
        low.frequency.value = 38;
        limit.threshold.value = -7;
        limit.knee.value = 4;
        limit.ratio.value = 20;
        limit.attack.value = 0.002;
        limit.release.value = 0.14;
        clip.curve = ceilingCurve();
        this.volume = g(1);
        this.meter = ac.createAnalyser();
        this.meter.fftSize = 1024;
        const verb = ac.createConvolver();
        this.white = this.fill(3, () => this.rnd() * 2 - 1);
        let b0 = 0,
            b1 = 0,
            b2 = 0;
        this.pink = this.fill(3, () => {
            const w = this.rnd() * 2 - 1;
            b0 = 0.997 * b0 + w * 0.0299;
            b1 = 0.963 * b1 + w * 0.1067;
            b2 = 0.57 * b2 + w * 0.29;
            return (b0 + b1 + b2 + w * 0.05) * 0.9;
        });
        verb.buffer = this.impulse(shape);
        this.room.connect(verb).connect(this.wet).connect(this.mix);
        this.mix
            .connect(into)
            .connect(low)
            .connect(limit)
            .connect(trim)
            .connect(clip)
            .connect(this.volume);
        this.volume.connect(this.meter);
        this.volume.connect(ac.destination);
    }
    now() {
        return this.clock ? this.clock() : this.ac.currentTime;
    }
    /** What is coming out of the speaker right now: pictures follow this one. */
    heard() {
        return this.now() - ((this.ac as AudioContext).outputLatency || 0);
    }
    rnd() {
        this.x ^= this.x << 13;
        this.x ^= this.x >>> 17;
        this.x ^= this.x << 5;
        return (this.x >>> 0) / 2 ** 32;
    }
    /** Around 1, plus or minus `r`. */
    about(r: number) {
        return 1 + (this.rnd() * 2 - 1) * r;
    }
    mark(kind: string, at: number, v = 1, more: Partial<Mark> = {}) {
        this.marks.push({ kind, at, v, end: at, ...more });
        if (this.marks.length > 400) this.marks.splice(0, 100);
    }
    /** 1 at the moment of a mark, fading at `k` per second. */
    pulse(kind: string, k = 6, who?: string) {
        const t = this.heard();
        let v = 0;
        for (const m of this.marks)
            if (m.kind === kind && m.at <= t && (who === undefined || m.who === who))
                v = Math.max(v, m.v * Math.exp(-(t - m.at) * k));
        return v;
    }
    fill(sec: number, fn: (i: number) => number, ch = 1) {
        const b = this.ac.createBuffer(
            ch,
            Math.max(1, Math.round(sec * this.ac.sampleRate)),
            this.ac.sampleRate
        );
        for (let c = 0; c < ch; c++) {
            const d = b.getChannelData(c);
            for (let i = 0; i < d.length; i++) d[i] = fn(i);
        }
        return b;
    }
    /** Sounds we compute ourselves are kept for a while, so a long game costs nothing extra. */
    keep(key: string, make: () => AudioBuffer) {
        const b = this.cache.get(key) ?? make();
        // Most recently used goes last; the oldest makes room.
        this.cache.delete(key);
        this.cache.set(key, b);
        if (this.cache.size > 56) this.cache.delete(this.cache.keys().next().value!);
        return b;
    }
    private impulse({ len, bright, early }: RoomShape) {
        const sr = this.ac.sampleRate,
            b = this.ac.createBuffer(2, Math.round(len * sr), sr);
        for (let c = 0; c < 2; c++) {
            const d = b.getChannelData(c);
            let y = 0;
            for (let i = 0; i < d.length; i++) {
                const t = i / sr,
                    k = clamp(bright * Math.exp((-t / len) * 3), 0.02, 1);
                y += (this.rnd() * 2 - 1 - y) * k;
                d[i] = y * Math.exp((-6.9 * t) / len) * Math.min(1, t / 0.012) * 0.5;
            }
            early.forEach((ms, j) => {
                const i = Math.round(((ms * (c ? 1.09 : 1)) / 1000) * sr);
                if (i < d.length) d[i]! += (j % 2 ? -1 : 1) * 0.55 * 0.8 ** j;
            });
        }
        return b;
    }
}

/** One short sound. Everything it creates is unplugged the moment its last source ends. */
export class Voice {
    readonly in: GainNode;
    readonly pan: StereoPannerNode;
    private nodes: AudioNode[] = [];
    private open = 0;
    constructor(
        readonly d: Desk,
        at: Place = HERE,
        gain = 1,
        send = 0.2,
        dest: AudioNode = d.mix
    ) {
        const ac = d.ac;
        d.live++;
        this.in = this.add(ac.createGain());
        this.in.gain.value = gain * (1 - at.far * 0.22);
        this.pan = this.add(ac.createStereoPanner());
        this.pan.pan.value = at.pan;
        const s = this.add(ac.createGain());
        s.gain.value = send * (1 + at.far * 1.3);
        if (at.far > 0.2) {
            // Air and distance take the top off.
            const f = this.filter("lowpass", mix(16000, 6500, at.far), 0.4);
            this.in.connect(f).connect(this.pan);
        } else this.in.connect(this.pan);
        this.pan.connect(dest);
        this.pan.connect(s).connect(d.room);
    }
    add<T extends AudioNode>(n: T) {
        this.nodes.push(n);
        return n;
    }
    /** Goes to the voice's own output unless told otherwise; null leaves it unplugged. */
    gain(v = 0, to: AudioNode | null = this.in) {
        const g = this.add(this.d.ac.createGain());
        g.gain.value = v;
        if (to) g.connect(to);
        return g;
    }
    filter(type: BiquadFilterType, f: number, q = 0.7, to?: AudioNode) {
        const n = this.add(this.d.ac.createBiquadFilter());
        n.type = type;
        n.frequency.value = f;
        n.Q.value = q;
        if (to) n.connect(to);
        return n;
    }
    private run(s: AudioScheduledSourceNode, t0: number, t1: number, offset?: number) {
        this.open++;
        this.add(s);
        if (offset === undefined) s.start(Math.max(0, t0));
        else (s as AudioBufferSourceNode).start(Math.max(0, t0), offset);
        s.stop(Math.max(t0, 0) + Math.max(0.005, t1 - t0));
        s.onended = () => {
            if (--this.open) return;
            for (const n of this.nodes) n.disconnect();
            this.nodes = [];
            this.d.live--;
        };
    }
    osc(type: OscillatorType | PeriodicWave, f: number, t0: number, t1: number, to: AudioNode) {
        const o = this.d.ac.createOscillator();
        if (type instanceof PeriodicWave) o.setPeriodicWave(type);
        else o.type = type;
        o.frequency.value = f;
        o.connect(to);
        this.run(o, t0, t1);
        return o;
    }
    noise(t0: number, t1: number, to: AudioNode, pink = false) {
        const s = this.d.ac.createBufferSource();
        s.buffer = pink ? this.d.pink : this.d.white;
        s.loop = true;
        s.connect(to);
        this.run(s, t0, t1, this.d.rnd() * 2.5);
        return s;
    }
    play(b: AudioBuffer, t0: number, to: AudioNode, rate = 1, dur = b.duration) {
        const s = this.d.ac.createBufferSource();
        s.buffer = b;
        s.playbackRate.value = rate;
        s.connect(to);
        this.run(s, t0, t0 + dur / Math.min(1, rate));
        return s;
    }
}

/** Decaying partials plus a contact click: how small solid things sound. [ratio, seconds to -60 dB, level] */
type Mode = [number, number, number];
const SOLID: Record<
    Material,
    { f: number; modes: Mode[]; click: number; body?: Mode[]; level: number }
> = {
    wood: {
        f: 520,
        modes: [
            [1, 0.13, 1],
            [2.41, 0.09, 0.7],
            [3.9, 0.055, 0.5],
            [6.2, 0.035, 0.3],
            [0.42, 0.16, 0.7]
        ],
        click: 0.5,
        level: 1
    },
    bone: {
        f: 1750,
        modes: [
            [1, 0.05, 1],
            [1.71, 0.04, 0.8],
            [2.63, 0.03, 0.5],
            [3.9, 0.02, 0.35]
        ],
        click: 0.7,
        level: 0.85
    },
    leather: {
        f: 165,
        modes: [
            [1, 0.13, 1],
            [1.72, 0.1, 0.7],
            [2.9, 0.07, 0.6],
            [5.3, 0.05, 0.6],
            [8.1, 0.03, 0.4]
        ],
        click: 0.5,
        level: 1.1
    },
    glass: {
        f: 1980,
        modes: [
            [1, 0.75, 0.8],
            [2.32, 0.5, 0.5],
            [4.25, 0.26, 0.28],
            [1.004, 0.7, 0.5]
        ],
        click: 0.25,
        level: 0.6
    },
    metal: {
        f: 760,
        modes: [
            [1, 0.32, 0.7],
            [2.76, 0.24, 0.6],
            [5.4, 0.13, 0.35],
            [1.47, 0.28, 0.45]
        ],
        click: 0.35,
        level: 0.7
    }
};
/** Four takes of the same knock, each struck in a slightly different place. */
function solid(d: Desk, m: Material, variant: number) {
    return d.keep(`${m}${variant}`, () => {
        const s = SOLID[m],
            sr = d.ac.sampleRate,
            len = Math.max(...s.modes.map(x => x[1])) * 1.05 + 0.02,
            ms = s.modes.map(([r, t, a]) => ({
                w: (2 * Math.PI * s.f * r * d.about(0.02)) / sr,
                k: 6.9 / (t * sr),
                a: a * d.about(0.35)
            }));
        let peak = 0,
            lp = 0;
        const b = d.fill(len, i => {
            let y = 0;
            for (const o of ms) y += o.a * Math.sin(o.w * i) * Math.exp(-o.k * i);
            lp += (d.rnd() * 2 - 1 - lp) * 0.6;
            y = y * Math.min(1, i / (sr * 0.0004)) + lp * s.click * 2 * Math.exp((-i / sr) * 900);
            peak = Math.max(peak, Math.abs(y));
            return y;
        });
        const c = b.getChannelData(0);
        for (let i = 0; i < c.length; i++) c[i]! *= s.level / peak;
        return b;
    });
}
export interface HitOpts {
    at?: number;
    place?: Place;
    /** Size: 1 = a die, 2 = something twice as big and lower. */ size?: number;
    gain?: number;
    send?: number;
}
/** Harder means louder and brighter, the way real things behave. */
export function knock(d: Desk, strength: number, m: Material, o: HitOpts = {}) {
    const s = clamp(strength),
        t = o.at ?? d.now(),
        v = new Voice(d, o.place, 0.9 * (o.gain ?? 1) * (0.06 + 0.94 * s ** 1.5), o.send ?? 0.25),
        f = v.filter("lowpass", 1100 * 2 ** (s * 3.7), 0.5, v.in);
    v.play(solid(d, m, Math.floor(d.rnd() * 4)), t, f, d.about(0.05) / (o.size ?? 1));
}

/** A plucked string after Karplus and Strong: a burst of noise chasing its own tail. Stereo pair, a hair out of tune. */
export function string(d: Desk, f: number, sec: number, bright: number, pick = 0.17) {
    return d.keep(`s${f.toFixed(1)}/${sec}/${bright.toFixed(2)}/${pick}`, () => {
        const sr = d.ac.sampleRate,
            b = d.ac.createBuffer(2, Math.round(sec * sr), sr);
        for (let c = 0; c < 2; c++) {
            const out = b.getChannelData(c),
                fc = f * semis(c ? 0.035 : -0.035),
                damp = mix(0.5, 0.2, bright),
                period = sr / fc - damp,
                n = Math.floor(period) + 2,
                frac = period - Math.floor(period),
                loss = 10 ** (-3 / (fc * sec * 0.95)),
                buf = new Float32Array(n);
            let lp = 0,
                prev = 0,
                peak = 0;
            const raw = Array.from(
                { length: n },
                () => (lp += (d.rnd() * 2 - 1 - lp) * mix(0.3, 0.75, bright))
            );
            const mean = raw.reduce((a, x) => a + x, 0) / n,
                p = Math.max(1, Math.round(n * pick));
            // Where you pluck decides which overtones are missing.
            for (let i = 0; i < n; i++) buf[i] = raw[i]! - mean - (raw[(i + n - p) % n]! - mean) * 0.9;
            for (let i = 0; i < out.length; i++) {
                const j = i % n,
                    a = buf[(i + 2) % n]!,
                    e = buf[(i + 1) % n]!;
                const x = e * frac + a * (1 - frac),
                    y = loss * ((1 - damp) * x + damp * prev);
                prev = x;
                buf[j] = y;
                out[i] = y;
                peak = Math.max(peak, Math.abs(y));
            }
            const fade = Math.round(sr * 0.05);
            for (let i = 0; i < out.length; i++)
                out[i]! *= (0.9 / peak) * Math.min(1, i / 24, (out.length - i) / fade);
        }
        return b;
    });
}
