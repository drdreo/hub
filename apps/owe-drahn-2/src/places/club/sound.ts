/** What the club sounds like from outside its wall: a kick and a bass, and more of it the higher the count. */
import { noise as value, rng } from "../kit.ts";

export const BPM = 118;
export interface Music {
    /** How open the wall is, 0..1, and how loud, 0..1. */ tune(open: number, level: number): void;
    /** Two hands on a record. */ scratch(at?: number): void;
    /** The train goes over. */ train(at?: number, seconds?: number): void;
    /** Beats since the start. */ beat(): number;
    stop(): void;
}

/** Four bars, made once and looped, so that no timer has to keep the beat. */
function loop(ac: BaseAudioContext) {
    const rate = ac.sampleRate,
        beat = (60 / BPM) * rate,
        n = Math.round(beat * 16),
        b = ac.createBuffer(1, n, rate),
        d = b.getChannelData(0),
        r = rng(9);
    const add = (at: number, sec: number, f: (t: number) => number) => {
        const s = Math.round(at * beat),
            m = Math.round(sec * rate);
        for (let i = 0; i < m; i++) d[(s + i) % n]! += f(i / rate);
    };
    for (let k = 0; k < 16; k++) {
        // The pitch falls, the tone is a little dirty: that is what small speakers can still play of it.
        add(k, 0.34, t => {
            const p = 2 * Math.PI * (47 * t + (96 / 26) * (1 - Math.exp(-t * 26)));
            return Math.tanh(Math.sin(p) * 1.9) * 0.62 * Math.exp(-t * 9) * Math.min(1, t * 900);
        });
        let last = 0;
        add(k + 0.5, 0.07, t => {
            const w = r() * 2 - 1,
                h = w - last;
            last = w;
            return h * 0.34 * Math.exp(-t * 48);
        });
        if (k % 2)
            add(
                k,
                0.16,
                t => (r() * 2 - 1) * 0.36 * Math.exp(-t * 24) * (0.6 + 0.4 * Math.sin(t * 1100))
            );
    }
    // A bass line that knows three notes and is proud of them.
    const line = [0, 0, 3, 0, 0, 0, -2, 0, 0, 0, 3, 5, 3, 0, -2, -5];
    for (let k = 0; k < 32; k++) {
        const half = line[k % 16]!,
            hz = 55 * 2 ** (half / 12) * (k % 7 === 5 ? 2 : 1);
        add(k / 2 + 0.25, 0.2, t => {
            const x = t * hz,
                saw = 2 * (x - Math.floor(x + 0.5)),
                sub = Math.sin(2 * Math.PI * x);
            return (saw * 0.62 + sub * 0.42) * 0.6 * Math.min(1, t * 200) * Math.exp(-t * 8);
        });
    }
    // One sour chord every second bar.
    for (const k of [6.75, 14.75])
        for (const hz of [220, 261.6, 329.6])
            add(k, 0.5, t => {
                const x = t * hz;
                return (2 * (x - Math.floor(x + 0.5)) * Math.exp(-t * 7) * Math.min(1, t * 300)) / 6;
            });
    return b;
}
function hiss(ac: BaseAudioContext, seconds: number, dark: number) {
    const b = ac.createBuffer(1, Math.round(ac.sampleRate * seconds), ac.sampleRate),
        d = b.getChannelData(0),
        r = rng(5);
    let v = 0;
    for (let i = 0; i < d.length; i++) {
        v += (r() * 2 - 1 - v) * dark;
        d[i] = v;
    }
    return b;
}

export function music(ac: BaseAudioContext, out: AudioNode): Music {
    const wall = ac.createBiquadFilter(),
        wall2 = ac.createBiquadFilter(),
        level = ac.createGain(),
        all = ac.createGain(),
        song = ac.createBufferSource(),
        start = ac.currentTime + 0.05,
        white = hiss(ac, 1, 1),
        brown = hiss(ac, 3, 0.02),
        going = new Set<AudioScheduledSourceNode>();
    let was = "";
    wall.type = wall2.type = "lowpass";
    wall.frequency.value = wall2.frequency.value = 170;
    wall.Q.value = 0.6;
    all.gain.value = 0.115;
    level.gain.value = 1;
    song.buffer = loop(ac);
    song.loop = true;
    song.connect(wall).connect(wall2).connect(level).connect(all).connect(out);
    song.start(start);
    const play = (s: AudioScheduledSourceNode, at: number, end: number) => {
        s.start(at);
        s.stop(end);
        going.add(s);
        s.onended = () => going.delete(s);
    };
    return {
        tune(open, loud) {
            const key = `${open.toFixed(2)}${loud.toFixed(1)}`;
            if (key === was) return;
            was = key;
            const now = ac.currentTime,
                hz = 170 * (3400 / 170) ** open;
            for (const f of [wall, wall2]) f.frequency.setTargetAtTime(hz, now, 0.12);
            level.gain.setTargetAtTime(loud * (0.72 + open * 0.33), now, loud < 0.5 ? 0.012 : 0.25);
        },
        scratch(at = ac.currentTime) {
            // Forward, back, and gone.
            const f = ac.createBiquadFilter(),
                g = ac.createGain(),
                s = ac.createBufferSource();
            s.buffer = white;
            f.type = "bandpass";
            f.Q.value = 3.5;
            g.gain.setValueAtTime(0, at);
            for (const [t, hz, v] of [
                [0.03, 700, 0.5],
                [0.12, 2600, 0.7],
                [0.17, 900, 0.05],
                [0.2, 1100, 0.6],
                [0.36, 3100, 0.55],
                [0.5, 420, 0]
            ] as const) {
                f.frequency.linearRampToValueAtTime(hz, at + t);
                g.gain.linearRampToValueAtTime(v, at + t);
            }
            s.connect(f).connect(g).connect(all);
            play(s, at, at + 0.55);
        },
        train(at = ac.currentTime, sec = 6) {
            const s = ac.createBufferSource(),
                f = ac.createBiquadFilter(),
                g = ac.createGain();
            s.buffer = brown;
            s.loop = true;
            f.type = "lowpass";
            f.frequency.value = 190;
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(3.4, at + sec * 0.4);
            g.gain.linearRampToValueAtTime(2.6, at + sec * 0.65);
            g.gain.linearRampToValueAtTime(0, at + sec);
            s.connect(f).connect(g).connect(all);
            play(s, at, at + sec);
            // Two axles over every joint in the rails, and glasses that answer.
            for (let k = 0; k < 7; k++) {
                const t0 = at + sec * 0.2 + (k * sec * 0.6) / 7,
                    loud = 1 - Math.abs(k - 3) / 5;
                for (const d of [0, 0.13]) {
                    const o = ac.createOscillator(),
                        v = ac.createGain();
                    o.frequency.setValueAtTime(120, t0 + d);
                    o.frequency.exponentialRampToValueAtTime(52, t0 + d + 0.09);
                    v.gain.setValueAtTime(0.32 * loud, t0 + d);
                    v.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.16);
                    o.connect(v).connect(all);
                    play(o, t0 + d, t0 + d + 0.18);
                }
                for (let j = 0; j < 4; j++) {
                    const o = ac.createOscillator(),
                        v = ac.createGain(),
                        t = t0 + 0.05 + value(k * 3.1, j * 5.3) * 0.4;
                    o.frequency.value = 2300 + value(j * 2.7, k * 1.9) * 1900;
                    v.gain.setValueAtTime(0.045 * loud, t);
                    v.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
                    o.connect(v).connect(all);
                    play(o, t, t + 0.13);
                }
            }
        },
        beat: () => Math.max(0, ((ac.currentTime - start) * BPM) / 60),
        stop() {
            song.stop();
            for (const s of going) s.stop();
            all.disconnect();
        }
    };
}
