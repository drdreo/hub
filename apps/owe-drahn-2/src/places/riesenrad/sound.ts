/**
 * Wind that grows with the height, iron and wood that complain, a barrel organ that stays below, pigeons.
 * The tune is our own.
 */
import { rng } from "../kit.ts";

export interface Ear {
    /** 0 on the ground, 1 at the top. */ high: number;
    /** A moment to be heard: filled by the place, played once. */ cue: (
        "bell" | "jerk" | "pigeons" | null
    )[];
}
// Beats and half tones above A3, three in a bar.
const TUNE: [number, number][] = [
    [0, 3],
    [1, 7],
    [2, 7],
    [3, 12],
    [4.5, 11],
    [5, 8],
    [6, 7],
    [7, 3],
    [8, 5],
    [9, 3],
    [11, 2],
    [12, 2],
    [13, 5],
    [14, 5],
    [15, 11],
    [16.5, 8],
    [17, 7],
    [18, 5],
    [19, 2],
    [20, 5],
    [21, 3]
];
export function sound(ac: AudioContext, out: AudioNode, ear: Ear) {
    const r = rng(41),
        nodes: AudioScheduledSourceNode[] = [],
        len = ac.sampleRate * 4,
        air = ac.createBuffer(1, len, ac.sampleRate),
        d = air.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
    const gain = (v: number, to: AudioNode = out) => {
            const g = ac.createGain();
            g.gain.value = v;
            g.connect(to);
            return g;
        },
        filter = (type: BiquadFilterType, hz: number, q: number, to: AudioNode) => {
            const f = ac.createBiquadFilter();
            f.type = type;
            f.frequency.value = hz;
            f.Q.value = q;
            f.connect(to);
            return f;
        },
        hiss = (to: AudioNode, rate = 1) => {
            const n = ac.createBufferSource();
            n.buffer = air;
            n.loop = true;
            n.playbackRate.value = rate;
            n.connect(to);
            n.start(0, r() * 3);
            nodes.push(n);
        },
        slow = (to: AudioParam, hz: number, depth: number) => {
            const o = ac.createOscillator(),
                g = ac.createGain();
            o.frequency.value = hz;
            g.gain.value = depth;
            o.connect(g).connect(to);
            o.start(0);
            nodes.push(o);
        };
    // Wind in two voices: the body, and a whistle in the window frame.
    const wind = gain(0.05),
        whistle = gain(0.002),
        body = filter("bandpass", 320, 0.6, wind),
        gap = filter("bandpass", 980, 9, whistle);
    hiss(body, 0.7);
    hiss(gap);
    slow(body.frequency, 0.07, 120);
    slow(gap.frequency, 0.11, 190);
    slow(wind.gain, 0.13, 0.012);
    // The fair: people as a murmur, and the organ behind them.
    const fair = gain(0.5),
        crowd = gain(0.045, fair);
    hiss(filter("bandpass", 560, 1.1, filter("lowpass", 900, 0.4, crowd)), 0.5);
    slow(crowd.gain, 0.23, 0.014);
    const organ = filter("lowpass", 1500, 0.5, filter("highpass", 260, 0.5, gain(0.32, fair)));
    const pipe = (at: number, hz: number, sec: number, v: number) => {
        for (const [k, a] of [
            [1, 1],
            [2, 0.55],
            [3, 0.2]
        ] as const) {
            const o = ac.createOscillator(),
                g = ac.createGain();
            o.type = k === 1 ? "triangle" : "sine";
            o.frequency.value = hz * k * (1 + (r() - 0.5) * 0.006);
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(v * a, at + 0.03);
            g.gain.setValueAtTime(v * a * 0.8, at + sec * 0.7);
            g.gain.linearRampToValueAtTime(0, at + sec);
            o.connect(g).connect(organ);
            o.start(at);
            o.stop(at + sec + 0.02);
        }
    };
    const beat = 0.36,
        verse = (at: number) => {
            TUNE.forEach(([b, n], i) =>
                pipe(
                    at + b * beat,
                    220 * 2 ** (n / 12),
                    ((TUNE[i + 1]?.[0] ?? 24) - b) * beat * 0.86,
                    0.07
                )
            );
            for (let bar = 0; bar < 8; bar++) {
                const low = [3, 3, 8, 3, 10, 10, 10, 3][bar]!;
                pipe(at + bar * 3 * beat, 110 * 2 ** (low / 12), beat * 0.8, 0.055);
                for (const q of [1, 2])
                    for (const t of [low === 10 ? 2 : low + 4, low + 7])
                        pipe(at + (bar * 3 + q) * beat, 220 * 2 ** ((t % 12) / 12), beat * 0.4, 0.026);
            }
        };
    /** Old iron: a short row of clicks that slip faster and faster, through a ringing filter. */
    const creak = (at: number, v: number, hz: number, sec: number) => {
        const f = filter("bandpass", hz, 11, gain(1)),
            f2 = filter("bandpass", hz * 2.7, 9, gain(0.4));
        let t = 0;
        while (t < sec) {
            const n = ac.createBufferSource(),
                g = ac.createGain();
            n.buffer = air;
            g.gain.setValueAtTime(v * (0.4 + r() * 0.6) * Math.sin((t / sec) * Math.PI), at + t);
            g.gain.exponentialRampToValueAtTime(0.0001, at + t + 0.016);
            n.connect(g);
            g.connect(f);
            g.connect(f2);
            n.start(at + t, r() * 3, 0.02);
            t += 0.052 - 0.03 * Math.sin((t / sec) * Math.PI) + r() * 0.01;
        }
    };
    const flutter = (at: number) => {
        const f = filter("bandpass", 900, 1.4, gain(0.16));
        for (let i = 0; i < 26; i++) {
            const n = ac.createBufferSource(),
                g = ac.createGain(),
                t = at + i * 0.062 + r() * 0.02;
            n.buffer = air;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.5 * (1 - i / 26), t + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
            n.connect(g).connect(f);
            n.start(t, r() * 3, 0.06);
        }
    };
    /** The conductor's bell. */
    const ding = (at: number, v: number) => {
        for (const [hz, a, sec] of [
            [1870, 1, 0.9],
            [2790, 0.5, 0.6],
            [4730, 0.25, 0.3]
        ] as const) {
            const o = ac.createOscillator(),
                g = gain(0);
            o.frequency.value = hz;
            g.gain.setValueAtTime(v * a, at);
            g.gain.exponentialRampToValueAtTime(0.0001, at + sec);
            o.connect(g);
            o.start(at);
            o.stop(at + sec);
        }
    };
    let tune = ac.currentTime + 1.2,
        groan = ac.currentTime + 3;
    const tick = () => {
        const t = ac.currentTime,
            h = ear.high;
        wind.gain.setTargetAtTime(0.03 + h * 0.075, t, 0.6);
        whistle.gain.setTargetAtTime(0.004 + h * h * 0.05, t, 0.6);
        fair.gain.setTargetAtTime(0.75 - 0.6 * h, t, 0.6);
        organ.frequency.setTargetAtTime(1700 - 1150 * h, t, 0.6);
        // Always a little ahead, so a busy page does not stumble.
        if (tune < t + 1) {
            verse(tune);
            tune += 24 * beat + (r() < 0.4 ? 5 + r() * 9 : 0);
        }
        if (groan < t + 0.3) {
            creak(groan, 0.5 + h * 0.5, 240 + r() * 260, 0.4 + r() * 0.7);
            groan += 3 + r() * 6 - h * 2;
        }
        for (const c of ear.cue.splice(0)) {
            if (c === "bell") for (const late of [0.02, 0.24]) ding(t + late, 0.05);
            if (c === "jerk") creak(t, 1.6, 170, 0.8);
            if (c === "pigeons") flutter(t);
        }
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => {
        clearInterval(timer);
        for (const n of nodes) {
            n.stop();
            n.disconnect();
        }
        for (const g of [wind, whistle, fair]) g.disconnect();
    };
}
