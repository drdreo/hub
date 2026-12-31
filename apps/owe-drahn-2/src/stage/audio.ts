/** Just enough sound to feel the hits. Struck things are a click of noise plus a few fading tones. */
import { Cell } from "../cell.ts";

/** Everything, only what the hands do, or nothing. */
export type Loudness = "all" | "dice" | "off";
const KEY = "od2:sound";
function remembered(): Loudness {
    try {
        const v = localStorage.getItem(KEY);
        if (v === "all" || v === "dice" || v === "off") return v;
    } catch {
        /* private mode */
    }
    // Phones often lie on one table together. Six rooms murmuring at once would be a mess.
    return globalThis.matchMedia?.("(pointer: coarse)").matches ? "dice" : "all";
}
export const loudness = new Cell<Loudness>(remembered());
loudness.subscribe(() => {
    try {
        localStorage.setItem(KEY, loudness.value);
    } catch {
        /* private mode */
    }
    level();
});
let ac: AudioContext | undefined, out: GainNode, room: GainNode, noise: AudioBuffer;
function level() {
    if (!ac) return;
    out.gain.setTargetAtTime(loudness.value === "off" ? 0 : 0.55, ac.currentTime, 0.05);
    room.gain.setTargetAtTime(
        loudness.value === "all" && !document.hidden ? 1 : 0,
        ac.currentTime,
        0.4
    );
    for (const r of rooms) r();
}
/** Rooms with a sound of their own: usually one, two while the place changes. Each looks what is wanted now. */
const rooms = new Set<() => void>();
/** A room's own sound. It runs while sound is allowed and wanted. Returns how to end it. */
export function ambience(play: (ac: AudioContext, out: AudioNode) => () => void) {
    let end: (() => void) | undefined;
    const look = () => {
        const wanted = !!ac && loudness.value === "all" && rooms.has(look);
        if (wanted === !!end) return;
        if (!wanted) return void (end?.(), (end = undefined));
        const g = ac!.createGain();
        g.gain.setValueAtTime(0, ac!.currentTime);
        g.gain.linearRampToValueAtTime(1, ac!.currentTime + 1.5);
        g.connect(room);
        const stop = play(ac!, g);
        end = () => {
            g.gain.cancelScheduledValues(ac!.currentTime);
            g.gain.setTargetAtTime(0, ac!.currentTime, 0.2);
            setTimeout(() => (stop(), g.disconnect()), 900);
        };
    };
    rooms.add(look);
    look();
    return () => {
        rooms.delete(look);
        look();
    };
}
/** Browsers only allow sound after a touch. */
export function wake() {
    if (!ac) {
        ac = new AudioContext();
        out = ac.createGain();
        out.gain.value = 0;
        room = ac.createGain();
        room.gain.value = 0;
        const c = ac.createDynamicsCompressor();
        out.connect(c).connect(ac.destination);
        room.connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        level();
    }
    // "interrupted" on an iPhone after a call, which TypeScript does not know.
    if (ac.state !== "running") void ac.resume().catch(() => {});
}
// For a finger only the end of a touch counts as one, for a mouse the beginning.
for (const type of ["pointerdown", "pointerup"])
    globalThis.addEventListener?.(type, wake, { capture: true });
globalThis.addEventListener?.("keydown", wake, { capture: true });
globalThis.document?.addEventListener("visibilitychange", level);

export interface Strike {
    /** [Hz, loudness, seconds] */ tones: [number, number, number][];
    /** [centre Hz, loudness, seconds, Q] */ noise?: [number, number, number, number];
    /** How far the pitch may stray, 0.05 = 5 %. */ spread?: number;
    /** Tones start higher and fall: weight. */ drop?: number;
    /** Seconds until it is at its loudest: a scrape or a rustle instead of a hit. */ rise?: number;
}
/** Puts one hit on a context, also an offline one, `at` seconds from its beginning. Returns how long it lasts. */
export function sound(
    ac: BaseAudioContext,
    to: AudioNode,
    hiss: AudioBuffer,
    s: Strike,
    power: number,
    at = 0
) {
    const off = 1 + (Math.random() - 0.5) * 2 * (s.spread ?? 0.04),
        fade = (g: GainNode, vol: number, sec: number) => {
            if (s.rise) {
                g.gain.setValueAtTime(0.0001, at);
                g.gain.linearRampToValueAtTime(vol * power, at + s.rise);
            } else g.gain.setValueAtTime(vol * power, at);
            g.gain.exponentialRampToValueAtTime(0.0001, at + sec);
        };
    let end = 0;
    for (const [hz, vol, sec] of s.tones) {
        const o = ac.createOscillator(),
            g = ac.createGain();
        o.frequency.setValueAtTime(hz * off * (1 + (s.drop ?? 0)), at);
        o.frequency.exponentialRampToValueAtTime(hz * off, at + 0.04);
        fade(g, vol, sec);
        o.connect(g).connect(to);
        o.start(at);
        o.stop(at + sec);
        end = Math.max(end, sec);
    }
    if (s.noise) {
        const [hz, vol, sec, q] = s.noise,
            n = ac.createBufferSource(),
            f = ac.createBiquadFilter(),
            g = ac.createGain();
        n.buffer = hiss;
        f.type = "bandpass";
        f.frequency.value = hz * off;
        f.Q.value = q;
        fade(g, vol, sec);
        n.connect(f).connect(g).connect(to);
        n.start(at, Math.random() * 0.3, sec + 0.02);
        end = Math.max(end, sec);
    }
    return end;
}
let busy = 0;
/** power 0..1, pan -1..1, `wait` in seconds for the second knock of two. */
export function strike(s: Strike, power: number, pan = 0, wait = 0) {
    if (!ac || ac.state !== "running" || document.hidden || power < 0.02 || busy > 24) return;
    const p = ac.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    p.connect(out);
    const end = sound(ac, p, noise, s, power, ac.currentTime + wait);
    busy++;
    setTimeout(() => (busy--, p.disconnect()), (wait + end) * 1000 + 60);
}
export const STRIKES = {
    slate: {
        tones: [
            [2350, 0.3, 0.05],
            [3720, 0.2, 0.035],
            [5900, 0.1, 0.02],
            [310, 0.35, 0.05]
        ],
        noise: [4200, 0.8, 0.018, 0.8],
        spread: 0.09
    },
    rim: {
        tones: [
            [520, 0.5, 0.09],
            [1130, 0.25, 0.06],
            [190, 0.5, 0.08]
        ],
        noise: [1500, 0.5, 0.03, 0.9],
        spread: 0.05
    },
    crack: {
        tones: [
            [62, 1, 0.5],
            [118, 0.6, 0.25],
            [1900, 0.2, 0.06]
        ],
        noise: [900, 1.3, 0.22, 0.5],
        drop: 0.8
    },
    chime: {
        tones: [
            [1320, 0.16, 0.5],
            [1980, 0.12, 0.6],
            [2640, 0.06, 0.4]
        ],
        spread: 0
    },
    rattle: {
        tones: [
            [410, 0.4, 0.04],
            [980, 0.2, 0.03]
        ],
        noise: [1300, 0.5, 0.02, 1.2],
        spread: 0.2
    },
    leather: {
        tones: [
            [84, 1.1, 0.16],
            [170, 0.5, 0.09]
        ],
        noise: [420, 1.1, 0.09, 0.6],
        drop: 0.6
    },
    wood: {
        tones: [
            [260, 0.5, 0.09],
            [640, 0.3, 0.06],
            [1500, 0.12, 0.03]
        ],
        noise: [1900, 0.5, 0.02, 0.8],
        spread: 0.08
    },
    pot: {
        tones: [
            [138, 0.9, 1.3],
            [331, 0.5, 1.6],
            [547, 0.35, 1.2],
            [892, 0.22, 0.8],
            [1460, 0.1, 0.4],
            [52, 1.1, 0.35]
        ],
        noise: [700, 0.9, 0.06, 0.5],
        drop: 0.12,
        spread: 0.03
    },
    whoosh: { tones: [], noise: [650, 0.35, 0.28, 0.7], spread: 0.2 },
    /** Bone on wood with the whole hand behind it. */
    slam: {
        tones: [
            [58, 1.2, 0.34],
            [124, 0.8, 0.2],
            // The speaker of a phone starts about here, so the hit must not only live below.
            [410, 0.9, 0.13],
            [830, 0.5, 0.07]
        ],
        noise: [1500, 2.2, 0.07, 0.6],
        drop: 0.5
    },
    /** A bent finger on a table top. Nothing else in the game sounds hollow like this. */
    knuckle: {
        tones: [
            [186, 1, 0.13],
            [402, 0.55, 0.085],
            [905, 0.3, 0.035]
        ],
        noise: [2300, 0.7, 0.012, 0.9],
        spread: 0.015
    },
    /** The small bell over an inn's door: the partials of real bells, minor third and all. */
    bell: {
        tones: [
            [294, 0.4, 2],
            [587, 0.5, 1.7],
            [698, 0.34, 1.3],
            [880, 0.22, 1],
            [1175, 0.32, 0.8],
            [1762, 0.12, 0.4]
        ],
        noise: [3200, 0.6, 0.015, 0.8],
        spread: 0
    },
    /** Leather dragged over wood. */
    scrape: { tones: [], noise: [520, 0.9, 0.5, 1.1], rise: 0.18, spread: 0.1 },
    splat: {
        tones: [[210, 0.8, 0.1]],
        noise: [880, 3.4, 0.2, 0.5],
        drop: 1.2,
        spread: 0.12
    },
    thud: {
        tones: [
            [74, 1.2, 0.2],
            [139, 0.5, 0.12],
            [390, 0.6, 0.08]
        ],
        noise: [520, 1.6, 0.09, 0.7],
        drop: 0.4,
        spread: 0.1
    },
    rustle: { tones: [], noise: [3900, 0.22, 0.34, 0.6], rise: 0.09, spread: 0.15 }
} satisfies Record<string, Strike>;
