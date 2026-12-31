/** Three in the morning with closed eyes: fat, sleet on canvas, a hum, and a crossing that ticks for the blind. */
import { rng } from "../kit.ts";

export interface Bed {
    /** Something drives by on a wet road. */ pass(): void;
    /** Tubes find their way back: pling, pling. */ start(): void;
    stop(): void;
}
export function bed(ac: BaseAudioContext, out: AudioNode): Bed {
    const all: AudioScheduledSourceNode[] = [],
        timers = new Set<ReturnType<typeof setTimeout>>(),
        r = rng(99),
        buffer = (sec: number, fill: (d: Float32Array, n: number) => void) => {
            const b = ac.createBuffer(1, Math.round(ac.sampleRate * sec), ac.sampleRate);
            fill(b.getChannelData(0), b.length);
            return b;
        },
        white = buffer(3.1, d => {
            for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
        }),
        play = (
            b: AudioBuffer,
            gain: number,
            type: BiquadFilterType,
            hz: number,
            q: number,
            rate = 1
        ) => {
            const s = ac.createBufferSource(),
                f = ac.createBiquadFilter(),
                g = ac.createGain();
            s.buffer = b;
            s.loop = true;
            s.playbackRate.value = rate;
            f.type = type;
            f.frequency.value = hz;
            f.Q.value = q;
            g.gain.value = gain;
            s.connect(f).connect(g).connect(out);
            s.start(0, r() * 2);
            all.push(s);
            return g;
        },
        later = (ms: number, fn: () => void) => {
            const id = setTimeout(() => {
                timers.delete(id);
                fn();
            }, ms);
            timers.add(id);
        };
    // Sleet on the awning: single drops, close together.
    play(
        buffer(4.3, (d, n) => {
            for (let k = 0; k < 520; k++) {
                const at = Math.floor(r() * (n - 900)),
                    a = 0.15 + r() ** 3 * 0.85,
                    f = 0.05 + r() * 0.12;
                for (let i = 0; i < 700; i++) d[at + i]! += Math.sin(i * f) * a * Math.exp(-i / 90);
            }
        }),
        0.03,
        "lowpass",
        2400,
        0.3
    );
    play(white, 0.012, "bandpass", 3400, 0.35, 0.83);
    // Fat: it crackles in waves.
    const fat = play(
        buffer(5.7, (d, n) => {
            for (let k = 0; k < 1500; k++) {
                const at = Math.floor(r() * (n - 200)),
                    a = r() ** 4;
                for (let i = 0; i < 160; i++) d[at + i]! += (r() * 2 - 1) * a * Math.exp(-i / 22);
            }
        }),
        0.1,
        "highpass",
        3800,
        0.4
    );
    // Water just below boiling.
    const pot = play(white, 0.05, "lowpass", 240, 3, 0.4);
    const wave = (g: GainNode, hz: number, depth: number) => {
        const o = ac.createOscillator(),
            k = ac.createGain();
        o.frequency.value = hz;
        k.gain.value = depth;
        o.connect(k).connect(g.gain);
        o.start();
        all.push(o);
    };
    wave(fat, 0.11, 0.035);
    wave(pot, 1.7, 0.018);
    wave(pot, 0.43, 0.016);
    // Tubes and the fridge.
    for (const [hz, v] of [
        [100, 0.012],
        [200, 0.005],
        [49.4, 0.014]
    ] as const) {
        const o = ac.createOscillator(),
            g = ac.createGain();
        o.type = "triangle";
        o.frequency.value = hz;
        g.gain.value = v;
        o.connect(g).connect(out);
        o.start();
        all.push(o);
    }
    const tone = (at: number, hz: number, to: number, sec: number, gain: number, purr = 0) => {
        const o = ac.createOscillator(),
            g = ac.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(hz, at);
        o.frequency.linearRampToValueAtTime(to, at + sec);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(gain, at + sec * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, at + sec);
        let end: AudioNode = o.connect(g);
        if (purr) {
            const am = ac.createGain(),
                l = ac.createOscillator(),
                k = ac.createGain();
            am.gain.value = 0.6;
            l.frequency.value = purr;
            k.gain.value = 0.4;
            l.connect(k).connect(am.gain);
            l.start(at);
            l.stop(at + sec + 0.05);
            end = end.connect(am);
        }
        end.connect(out);
        o.start(at);
        o.stop(at + sec + 0.05);
    };
    // The crossing ticks for people who cannot see it, all night.
    let next = ac.currentTime + 0.4;
    const ticks = () => {
        for (; next < ac.currentTime + 3; next += 1.1) tone(next, 940, 900, 0.03, 0.011);
        later(1500, ticks);
    };
    ticks();
    // The pigeon talks in its sleep.
    const coo = () => {
        const t = ac.currentTime + 0.1;
        tone(t, 330, 410, 0.42, 0.028, 27);
        tone(t + 0.5, 420, 340, 0.62, 0.034, 24);
        tone(t + 1.25, 320, 300, 0.26, 0.02, 22);
        later(24_000 + r() * 26_000, coo);
    };
    later(9000, coo);
    return {
        pass() {
            const t = ac.currentTime,
                s = ac.createBufferSource(),
                f = ac.createBiquadFilter(),
                g = ac.createGain(),
                p = ac.createStereoPanner();
            s.buffer = white;
            s.loop = true;
            f.type = "bandpass";
            f.Q.value = 0.5;
            // Comes, brakes, waits for nobody, backs out, goes. The times are those of `drive`.
            f.frequency.setValueAtTime(420, t);
            f.frequency.linearRampToValueAtTime(1300, t + 2);
            f.frequency.linearRampToValueAtTime(300, t + 4.6);
            f.frequency.setValueAtTime(300, t + 11);
            f.frequency.linearRampToValueAtTime(1700, t + 12.8);
            f.frequency.linearRampToValueAtTime(500, t + 15);
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.05, t + 1.8);
            g.gain.linearRampToValueAtTime(0.004, t + 4.6);
            g.gain.setValueAtTime(0.004, t + 8.4);
            g.gain.linearRampToValueAtTime(0.016, t + 9.5);
            g.gain.linearRampToValueAtTime(0.006, t + 10.8);
            g.gain.linearRampToValueAtTime(0.085, t + 12.8);
            g.gain.linearRampToValueAtTime(0, t + 15);
            p.pan.setValueAtTime(0.6, t + 11);
            p.pan.linearRampToValueAtTime(-0.7, t + 14.6);
            s.connect(f).connect(g).connect(p).connect(out);
            s.start(t);
            s.stop(t + 15.1);
            // A diesel, of course.
            for (const [hz, v] of [
                [41, 0.05],
                [82, 0.022]
            ] as const) {
                const o = ac.createOscillator(),
                    k = ac.createGain();
                o.type = "triangle";
                o.frequency.setValueAtTime(hz * 1.4, t);
                o.frequency.linearRampToValueAtTime(hz, t + 4.6);
                o.frequency.setValueAtTime(hz, t + 8.4);
                o.frequency.linearRampToValueAtTime(hz * 1.2, t + 9.5);
                o.frequency.linearRampToValueAtTime(hz, t + 10.8);
                o.frequency.linearRampToValueAtTime(hz * 1.7, t + 12.8);
                k.gain.setValueAtTime(0, t);
                k.gain.linearRampToValueAtTime(v, t + 2.6);
                k.gain.setValueAtTime(v, t + 12.6);
                k.gain.linearRampToValueAtTime(0, t + 15);
                o.connect(k).connect(p);
                o.start(t);
                o.stop(t + 15.1);
                all.push(o);
            }
            // And the indicator.
            for (let i = 0; i < 6; i++)
                tone(t + 2.2 + i * 0.36, i % 2 ? 1500 : 1900, 1400, 0.02, 0.014);
            all.push(s);
        },
        start() {
            const t = ac.currentTime;
            for (const [at, v] of [
                [0, 0.05],
                [0.21, 0.035],
                [0.56, 0.05]
            ] as const) {
                tone(t + at, 2380, 2360, 0.16, v);
                tone(t + at, 5130, 5100, 0.07, v * 0.5);
            }
        },
        stop() {
            for (const id of timers) clearTimeout(id);
            timers.clear();
            for (const s of all)
                try {
                    s.stop();
                } catch {
                    /* already over */
                }
        }
    };
}
