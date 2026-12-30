/** Just enough sound to feel the hits. Struck things are a click of noise plus a few fading tones. */
let ac: AudioContext | undefined, out: GainNode, noise: AudioBuffer;
/** Browsers only allow sound after a touch. */
export function wake() {
    if (!ac) {
        ac = new AudioContext();
        out = ac.createGain();
        out.gain.value = 0.55;
        const c = ac.createDynamicsCompressor();
        out.connect(c).connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") void ac.resume();
}
addEventListener("pointerdown", wake, { capture: true });
addEventListener("keydown", wake, { capture: true });

export interface Strike {
    /** [Hz, loudness, seconds] */ tones: [number, number, number][];
    /** [centre Hz, loudness, seconds, Q] */ noise?: [number, number, number, number];
    /** How far the pitch may stray, 0.05 = 5 %. */ spread?: number;
    /** Tones start higher and fall: weight. */ drop?: number;
}
let busy = 0;
/** power 0..1, pan -1..1 */
export function strike(s: Strike, power: number, pan = 0) {
    if (!ac || ac.state !== "running" || document.hidden || power < 0.02 || busy > 24) return;
    const t = ac.currentTime,
        p = ac.createStereoPanner(),
        off = 1 + (Math.random() - 0.5) * 2 * (s.spread ?? 0.04);
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    p.connect(out);
    let end = 0;
    for (const [hz, vol, sec] of s.tones) {
        const o = ac.createOscillator(),
            g = ac.createGain();
        o.frequency.setValueAtTime(hz * off * (1 + (s.drop ?? 0)), t);
        o.frequency.exponentialRampToValueAtTime(hz * off, t + 0.04);
        g.gain.setValueAtTime(vol * power, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
        o.connect(g).connect(p);
        o.start(t);
        o.stop(t + sec);
        end = Math.max(end, sec);
    }
    if (s.noise) {
        const [hz, vol, sec, q] = s.noise,
            n = ac.createBufferSource(),
            f = ac.createBiquadFilter(),
            g = ac.createGain();
        n.buffer = noise;
        f.type = "bandpass";
        f.frequency.value = hz * off;
        f.Q.value = q;
        g.gain.setValueAtTime(vol * power, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
        n.connect(f).connect(g).connect(p);
        n.start(t, Math.random() * 0.5, sec + 0.02);
        end = Math.max(end, sec);
    }
    busy++;
    setTimeout(() => (busy--, p.disconnect()), end * 1000 + 60);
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
    whoosh: { tones: [], noise: [650, 0.35, 0.28, 0.7], spread: 0.2 }
} satisfies Record<string, Strike>;
