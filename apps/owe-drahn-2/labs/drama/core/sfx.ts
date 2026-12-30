/** Only the sounds the hand and the four moments cannot do without. The real soundtrack is another lab. */
let ac: AudioContext | null = null,
    noise: AudioBuffer | null = null;
const silent =
    new URLSearchParams(location.search).has("manual") ||
    new URLSearchParams(location.search).has("mute");
if (!silent)
    addEventListener(
        "pointerdown",
        () => {
            ac ??= new AudioContext();
            void ac.resume();
        },
        true
    );

function burst(
    ms: number,
    freq: number,
    q: number,
    vol: number,
    type: BiquadFilterType = "bandpass",
    to = freq
) {
    if (!ac || ac.state !== "running") return;
    if (!noise) {
        noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ac.createBufferSource(),
        f = ac.createBiquadFilter(),
        g = ac.createGain(),
        t = ac.currentTime;
    s.buffer = noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    s.connect(f).connect(g).connect(ac.destination);
    s.start(t, Math.random());
    s.stop(t + ms / 1000);
}
function tone(ms: number, from: number, to: number, vol: number, type: OscillatorType = "sine") {
    if (!ac || ac.state !== "running") return;
    const o = ac.createOscillator(),
        g = ac.createGain(),
        t = ac.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + ms / 1000);
}
export const sfx = {
    /** One tooth of the ratchet. k rises from 0 to 1 over the turn. */
    clack(k: number, heavy = 1) {
        burst(28, 2600 + k * 900, 5, 0.5 * heavy);
        tone(60, 210 + k * 60, 90, 0.35 * heavy, "triangle");
        if ("vibrate" in navigator && navigator.userActivation?.hasBeenActive)
            navigator.vibrate(7 + heavy * 5);
    },
    /** The valve gives way. */
    clunk() {
        burst(90, 900, 1.5, 0.7);
        tone(260, 130, 42, 0.8);
        if ("vibrate" in navigator && navigator.userActivation?.hasBeenActive) navigator.vibrate(45);
    },
    hiss: (ms: number, vol = 0.3) => burst(ms, 5200, 0.6, vol, "bandpass", 700),
    thud: (vol = 0.8) => {
        burst(120, 400, 0.8, vol * 0.6, "lowpass");
        tone(320, 95, 34, vol);
    },
    bang: (vol = 0.9) => {
        burst(420, 2400, 0.4, vol, "lowpass", 180);
        tone(500, 120, 28, vol);
    },
    /** A wooden chip on a table. */
    tok: (pitch = 1, vol = 0.4) => tone(70, 620 * pitch, 300 * pitch, vol, "triangle"),
    ping: (pitch = 1, vol = 0.25) => tone(900, 1320 * pitch, 1310 * pitch, vol)
};
