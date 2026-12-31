/**
 * A bar with closed eyes: a small room full of leather, somebody far away playing the vibraphone too slowly, a bass,
 * brushes on a snare, a glass now and then. All of it stops when the fuse goes.
 */
import type { Doing } from "./keeper.ts";

export interface Band {
    /** What the barkeeper does, one can hear. */ hear(what: Doing): void;
    /** 0 silence, 1 as usual. The music hangs on the same line as the light. */ power(k: number): void;
    stop(): void;
}
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Four bars, two chords in each: roots for the bass, the rest for the vibraphone. C minor, no hurry. */
const TUNE: [number, number[]][] = [
    [36, [63, 67, 70, 74]],
    [41, [60, 63, 69, 74]],
    [34, [62, 65, 69, 72]],
    [39, [58, 62, 67, 70]],
    [44, [60, 63, 67, 70]],
    [38, [60, 65, 68, 72]],
    [43, [59, 65, 68, 71]],
    [43, [58, 64, 68, 73]]
];
const BEAT = 60 / 66;

export function band(ac: BaseAudioContext, out: AudioNode): Band {
    const master = ac.createGain(),
        music = ac.createGain(),
        noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate),
        d = noise.getChannelData(0),
        sources = new Set<AudioScheduledSourceNode>();
    let seed = 77,
        brown = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    master.connect(out);
    // It plays round the corner: no treble.
    const corner = ac.createBiquadFilter();
    corner.type = "lowpass";
    corner.frequency.value = 1900;
    music.connect(corner).connect(master);

    const run = <T extends AudioScheduledSourceNode>(s: T, from: number, to?: number) => {
        sources.add(s);
        s.onended = () => {
            sources.delete(s);
            s.disconnect();
        };
        s.start(from);
        if (to) s.stop(to);
        return s;
    };
    const tone = (f: number, at: number, vol: number, sec: number, to: AudioNode, soft = 0.006) => {
        const o = ac.createOscillator(),
            g = ac.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(vol, at + soft);
        g.gain.exponentialRampToValueAtTime(0.0001, at + sec);
        o.connect(g).connect(to);
        run(o, at, at + sec + 0.02);
    };
    const hiss = (
        at: number,
        f: number,
        q: number,
        vol: number,
        up: number,
        down: number,
        to: AudioNode
    ) => {
        const s = ac.createBufferSource(),
            b = ac.createBiquadFilter(),
            g = ac.createGain();
        s.buffer = noise;
        s.loop = true;
        s.loopStart = rnd();
        b.type = "bandpass";
        b.frequency.value = f;
        b.Q.value = q;
        // Without this the first sample gets through at full volume.
        g.gain.value = 0;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(vol, at + up);
        g.gain.exponentialRampToValueAtTime(0.0001, at + up + down);
        s.connect(b).connect(g).connect(to);
        run(s, at, at + up + down + 0.02);
    };
    // The room itself: people murmuring behind leather, a cooling cupboard.
    {
        const b = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate),
            x = b.getChannelData(0);
        for (let i = 0; i < x.length; i++) x[i] = brown = (brown + 0.02 * (rnd() * 2 - 1)) / 1.02;
        // The ends have to meet.
        const n = ac.sampleRate >> 1;
        for (let i = 0; i < n; i++) x[i] = x[i]! * (i / n) + x[x.length - n + i]! * (1 - i / n);
        const s = ac.createBufferSource(),
            f = ac.createBiquadFilter(),
            g = ac.createGain();
        s.buffer = b;
        s.loop = true;
        s.loopEnd = 5.5;
        f.type = "lowpass";
        f.frequency.value = 420;
        g.gain.value = 0.16;
        s.connect(f).connect(g).connect(master);
        run(s, 0);
    }
    const glass = (at: number, vol: number, f = 2300 + rnd() * 900) => {
        tone(f, at, vol, 0.5, master, 0.001);
        tone(f * 2.71, at, vol * 0.45, 0.22, master, 0.001);
        tone(f * 5.1, at, vol * 0.16, 0.09, master, 0.001);
    };
    let bar = 0,
        next = ac.currentTime + 0.3,
        clink = ac.currentTime + 5;
    const plan = (until: number) => {
        while (next < until) {
            const [root, chord] = TUNE[bar % TUNE.length]!,
                t = next;
            for (const [i, f] of [root, root + (bar % 2 ? 10 : 7)].entries()) {
                const at = t + i * BEAT * (i && bar % 4 === 3 ? 1.5 : 1);
                tone(hz(f), at, 0.075, 0.9, music, 0.012);
                tone(hz(f) * 2, at, 0.026, 0.45, music, 0.01);
                tone(hz(f) * 3, at, 0.009, 0.2, music);
            }
            // Brushes: one long stroke, one short.
            hiss(t, 3200, 0.5, 0.01, BEAT * 0.5, BEAT * 0.4, music);
            hiss(t + BEAT, 4200, 0.6, 0.018, 0.02, 0.22, music);
            // The vibraphone leaves out a lot.
            if (rnd() < 0.78)
                for (const [i, m] of chord.entries()) {
                    if (rnd() < 0.3) continue;
                    const at = t + i * 0.045 + (rnd() < 0.3 ? BEAT * 0.66 : 0) + rnd() * 0.02;
                    tone(hz(m), at, 0.017, 2.6, music, 0.004);
                    tone(hz(m) * 1.004, at, 0.012, 2.4, music, 0.004);
                    tone(hz(m) * 4, at, 0.0035, 0.5, music, 0.002);
                }
            next += BEAT * 2;
            bar++;
        }
        while (clink < until) {
            glass(clink, 0.009 + rnd() * 0.008);
            if (rnd() < 0.35) glass(clink + 0.09, 0.008);
            clink += 5 + rnd() * 11;
        }
    };
    plan(ac.currentTime + 1.5);
    const timer = setInterval(() => {
        // A tab that slept does not have to catch up.
        next = Math.max(next, ac.currentTime + 0.05);
        clink = Math.max(clink, ac.currentTime + 0.05);
        plan(ac.currentTime + 1.5);
    }, 400);
    let k = 1;
    return {
        hear(what) {
            const t = ac.currentTime + 0.05;
            if (what === "shake") {
                // Ice against steel, three strokes a second there and back, from soft to hard and off again.
                for (let i = 0; i < 17; i++) {
                    const at = t + 0.55 + i * 0.165,
                        v = Math.sin(((i + 1) / 18) * Math.PI) ** 0.6 * (i % 2 ? 0.75 : 1);
                    hiss(at, 5200 + rnd() * 900, 1.1, 0.05 * v, 0.004, 0.075, master);
                    hiss(at + 0.018, 2100, 2.2, 0.032 * v, 0.004, 0.05, master);
                    tone(1450 + rnd() * 500, at, 0.008 * v, 0.06, master, 0.001);
                }
            } else if (what === "pour") {
                // A thin thread into a glass that gets fuller: the note climbs.
                for (let i = 0; i < 11; i++)
                    hiss(t + 0.3 + i * 0.11, 900 + i * 95, 6, 0.028, 0.05, 0.12, master);
            } else if (what === "watch") {
                // Glass on polished stone, slower and slower, and a small knock at the end.
                hiss(t + 0.25, 1250, 2.4, 0.026, 0.12, 1.9, master);
                hiss(t + 0.25, 3400, 3, 0.008, 0.1, 1.4, master);
                glass(t + 2.25, 0.018, 2650);
            } else if (what === "toast") glass(t + 0.8, 0.03, 2100);
        },
        power(to) {
            if (Math.abs(to - k) < 0.04) return;
            k = to;
            music.gain.setTargetAtTime(to, ac.currentTime, to < 0.3 ? 0.05 : 0.5);
        },
        stop() {
            clearInterval(timer);
            for (const s of sources) s.stop();
            master.disconnect();
        }
    };
}
