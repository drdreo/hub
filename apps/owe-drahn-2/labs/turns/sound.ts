/** Only what the turn needs: a tick, a thud, a knock, a creak. Off in fast-forward and with ?mute. */
let ac: AudioContext | null = null,
    out: GainNode,
    noise: AudioBuffer;
const q = new URLSearchParams(location.search),
    off = q.has("mute") || q.has("manual") || Number(q.get("fast") ?? 1) > 2;
if (!off)
    addEventListener(
        "pointerdown",
        () => {
            if (ac) return void ac.resume();
            ac = new AudioContext();
            out = new GainNode(ac, { gain: 0.35 });
            out.connect(ac.destination);
            noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
            const d = noise.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        },
        { capture: true }
    );
const env = (g: number, len: number, at = 0) => {
    const t = ac!.currentTime + at,
        n = new GainNode(ac!, { gain: 0 });
    n.gain.setValueAtTime(g, t);
    n.gain.exponentialRampToValueAtTime(0.0008, t + len);
    n.connect(out);
    return n;
};
function hiss(freq: number, qv: number, g: number, len: number, at = 0, to = freq) {
    if (!ac) return;
    const s = new AudioBufferSourceNode(ac, { buffer: noise }),
        f = new BiquadFilterNode(ac, { type: "bandpass", frequency: freq, Q: qv }),
        t = ac.currentTime + at;
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    s.connect(f).connect(env(g, len, at));
    s.start(t, Math.random() * 0.4, len);
}
function tone(freq: number, to: number, g: number, len: number, at = 0, type: OscillatorType = "sine") {
    if (!ac) return;
    const t = ac.currentTime + at,
        o = new OscillatorNode(ac, { frequency: freq, type });
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(env(g, len, at));
    o.start(t);
    o.stop(t + len);
}
export const sound = {
    tick: (hard = 0.5) => hiss(2600 + Math.random() * 500, 7, 0.25 + hard * 0.5, 0.035),
    thud: (g = 0.6) => (tone(120, 52, g, 0.16), hiss(420, 1.5, g * 0.5, 0.07)),
    /** Two knuckles on wood: it's you. */
    knock: () => [0, 0.13].forEach(at => (tone(210, 120, 0.8, 0.09, at), hiss(900, 3, 0.7, 0.05, at))),
    whoosh: (g = 0.4) => hiss(300, 1.2, g, 0.28, 0, 1300),
    creak: (g = 0.12) => tone(520 + Math.random() * 90, 410, g, 0.2, 0, "triangle"),
    slam: () => (tone(95, 34, 1, 0.45), hiss(240, 0.8, 0.9, 0.2)),
    click: () => (hiss(3400, 4, 0.7, 0.03), tone(1500, 700, 0.12, 0.05))
};
/** A buzz in the hand and a mark on the tab, for people looking elsewhere. */
export function nudge(mine: boolean, hard = false) {
    if (mine && !off) navigator.vibrate?.(hard ? [70, 50, 140] : [35, 60, 35]);
    document.title = mine ? "● Your turn" : "Owe drahn";
}
