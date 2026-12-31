/** Eyes closed: rain on the glass, four tables talking at once, a tap, a glass. And the tram. */
import { clamp } from "../kit.ts";

export interface Voices {
    /** The tram goes by. `s`: how long until it is in the middle. */ tram(s: number): void;
    /** 0..1. When it gets serious at one table, the others stop talking. */ hush(k: number): void;
    /** Chalk on slate. */ chalk(): void;
}

export function beislSound(ac: AudioContext, out: AudioNode, ready: (v: Voices | null) => void) {
    const len = ac.sampleRate * 3,
        noise = ac.createBuffer(1, len, ac.sampleRate),
        d = noise.getChannelData(0),
        all = new Set<AudioScheduledSourceNode>();
    let brown = 0;
    // Half white, half brown: enough for rain and for a wheel.
    for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        brown = (brown + 0.03 * w) / 1.03;
        d[i] = w * 0.35 + brown * 3;
    }
    const start = <T extends AudioScheduledSourceNode>(n: T, at: number, end?: number) => {
            all.add(n);
            n.onended = () => all.delete(n);
            n.start(at);
            if (end) n.stop(end);
            return n;
        },
        hiss = (
            type: BiquadFilterType,
            hz: number,
            q: number,
            to: AudioNode,
            at = ac.currentTime,
            end?: number
        ) => {
            const s = ac.createBufferSource(),
                f = ac.createBiquadFilter();
            s.buffer = noise;
            s.loop = true;
            s.playbackRate.value = 0.85 + Math.random() * 0.3;
            f.type = type;
            f.frequency.value = hz;
            f.Q.value = q;
            s.connect(f).connect(to);
            start(s, at, end);
            return f;
        },
        gain = (v: number, to: AudioNode = out) => {
            const g = ac.createGain();
            g.gain.value = v;
            g.connect(to);
            return g;
        };

    // Rain, behind glass.
    hiss("bandpass", 2600, 0.5, gain(0.03));
    // People. Each is a buzz through a mouth that opens four times a second.
    const talk = gain(1),
        people = [104, 128, 96, 188, 142, 212].map((hz, i) => {
            const pan = ac.createStereoPanner(),
                level = gain(0, pan),
                mouth = ac.createBiquadFilter(),
                voice = ac.createOscillator(),
                lid = ac.createBiquadFilter();
            pan.pan.value = [-0.8, -0.5, 0.2, 0.7, 0.85, -0.2][i]!;
            pan.connect(talk);
            voice.type = "sawtooth";
            voice.frequency.value = hz;
            mouth.type = "bandpass";
            mouth.Q.value = 2.2;
            mouth.frequency.value = 480;
            lid.type = "lowpass";
            lid.frequency.value = 900;
            voice.connect(mouth).connect(lid).connect(level);
            start(voice, ac.currentTime);
            return { voice, mouth, level, hz, next: ac.currentTime + Math.random() * 2, left: 0 };
        });
    // The murmur below them that nobody could name.
    hiss("bandpass", 330, 0.9, gain(0.09, talk));

    const ding = (hz: number, at: number, v: number, sec: number, to: AudioNode = out) => {
            for (const [m, k] of [
                [1, 1],
                [2.76, 0.45],
                [5.4, 0.2]
            ] as const) {
                const o = ac.createOscillator(),
                    g = ac.createGain();
                o.frequency.value = hz * m;
                g.gain.setValueAtTime(0.0001, at);
                g.gain.exponentialRampToValueAtTime(v * k, at + 0.004);
                g.gain.exponentialRampToValueAtTime(0.0001, at + sec / m);
                o.connect(g).connect(to);
                start(o, at, at + sec / m + 0.02);
            }
        },
        side = (p: number) => {
            const s = ac.createStereoPanner();
            s.pan.value = p;
            s.connect(out);
            return s;
        };
    let glass = ac.currentTime + 1.5,
        tap = ac.currentTime + 6;
    /** Writes the next seconds of the evening. */
    const plan = (until: number) => {
        for (const p of people)
            while (p.next < until) {
                const t = p.next;
                if (p.left <= 0) {
                    // Finished the sentence. Let somebody else.
                    p.left = 4 + Math.floor(Math.random() * 14);
                    p.next += 0.5 + Math.random() * 3.2;
                    continue;
                }
                p.left--;
                const syl = 0.11 + Math.random() * 0.13,
                    v = 0.055 * (0.5 + Math.random() * 0.5);
                p.level.gain.setTargetAtTime(v, t, 0.02);
                p.level.gain.setTargetAtTime(0.0001, t + syl * 0.6, 0.035);
                p.mouth.frequency.setTargetAtTime(320 + Math.random() * 620, t, 0.03);
                p.voice.frequency.setTargetAtTime(
                    p.hz * (0.9 + Math.random() * 0.22 + (p.left < 2 ? -0.1 : 0)),
                    t,
                    0.05
                );
                p.next += syl;
            }
        while (glass < until) {
            const s = side(Math.random() * 1.6 - 0.8),
                hz = 1500 + Math.random() * 1300;
            ding(hz, glass, 0.014 + Math.random() * 0.012, 0.5, s);
            // Prost.
            if (Math.random() < 0.4) ding(hz * 1.13, glass + 0.07, 0.012, 0.4, s);
            glass += 1.8 + Math.random() * 5;
        }
        while (tap < until) {
            // A glass fills: the note climbs.
            const g = gain(0, side(-0.6)),
                f = hiss("bandpass", 420, 3, g, tap, tap + 3.4);
            g.gain.setValueAtTime(0, tap);
            g.gain.linearRampToValueAtTime(0.05, tap + 0.2);
            g.gain.setValueAtTime(0.05, tap + 2.8);
            g.gain.linearRampToValueAtTime(0, tap + 3.3);
            f.frequency.setValueAtTime(420, tap);
            f.frequency.exponentialRampToValueAtTime(1150, tap + 3.2);
            tap += 14 + Math.random() * 16;
        }
    };
    plan(ac.currentTime + 12);
    const timer = setInterval(() => plan(ac.currentTime + 6), 3000);

    ready({
        tram(s) {
            const t = ac.currentTime,
                mid = t + s,
                end = mid + s * 1.5 + 0.6,
                pan = ac.createStereoPanner(),
                g = gain(0, pan);
            pan.pan.setValueAtTime(0.8, t);
            pan.pan.linearRampToValueAtTime(-0.5, end);
            pan.connect(out);
            hiss("lowpass", 170, 0.7, g, t, end);
            const rail = gain(0.25, g);
            hiss("bandpass", 1250, 9, rail, t, end);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.2, mid);
            g.gain.exponentialRampToValueAtTime(0.0001, end);
            // Two on the bell, as the rules say.
            const bell = Math.max(t + 0.05, mid - s * 0.45);
            ding(1080, bell, 0.05, 0.9, pan);
            ding(1080, bell + 0.24, 0.05, 1.1, pan);
        },
        hush(k) {
            talk.gain.setTargetAtTime(1 - 0.85 * clamp(k), ac.currentTime, 0.5);
        },
        chalk() {
            const t = ac.currentTime + 0.05,
                g = gain(0);
            hiss("highpass", 3200, 1, g, t, t + 0.3);
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.06, t + 0.03);
            g.gain.setTargetAtTime(0, t + 0.12, 0.03);
        }
    });
    return () => {
        ready(null);
        clearInterval(timer);
        for (const n of all) {
            n.onended = null;
            n.stop();
        }
        all.clear();
    };
}
