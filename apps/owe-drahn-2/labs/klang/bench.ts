/** Renders any moment without a loudspeaker and puts numbers on it. Driven by check.mjs. */
import { make, room } from "./api.ts";
import { Desk } from "./desk.ts";
import { CREW, MOMENTS, roll, throwIt, type MomentId, type Script } from "./moments.ts";
import { Pump } from "./pump.ts";
import { Stimmen } from "./stimmen.ts";
import type { Take } from "./take.ts";

const SR = 44100;
export interface Shot {
    l: Float32Array;
    r: Float32Array;
    /** voices still alive at the end */ live: number;
    peakLive: number;
    marks: { kind: string; at: number }[];
    take: Take;
}
export async function render(
    id: string,
    n: number,
    script: Script,
    sec: number,
    prep?: (t: Take) => void
): Promise<Shot> {
    const ac = new OfflineAudioContext(2, Math.ceil(sec * SR), SR),
        d = new Desk(ac, room(id)),
        take = make(id, d);
    let waits: { at: number; go: () => void }[] = [],
        peakLive = 0;
    const flush = () =>
        new Promise<void>(r => {
            const c = new MessageChannel();
            c.port1.onmessage = () => r();
            c.port2.postMessage(0);
        });
    const wait = (s: number) => new Promise<void>(go => waits.push({ at: ac.currentTime + s, go }));
    if (take instanceof Stimmen) take.seat(CREW);
    take.set(n, "playing");
    if (take instanceof Stimmen) (take as any).nextMutter = 1e9;
    prep?.(take);
    void (async () => {
        await wait(take instanceof Pump ? 0.5 : 0.25);
        await script(take, wait, CREW);
    })();
    for (let t = 0; t < sec - 0.02; t += 0.02)
        void ac.suspend(t).then(async () => {
            take.tick(ac.currentTime);
            const due = waits.filter(w => w.at <= ac.currentTime + 1e-6);
            waits = waits.filter(w => !due.includes(w));
            for (const w of due) w.go();
            await flush();
            peakLive = Math.max(peakLive, d.live);
            void ac.resume();
        });
    const b = await ac.startRendering();
    await flush();
    return {
        l: b.getChannelData(0),
        r: b.getChannelData(1),
        live: d.live,
        peakLive,
        marks: d.marks.map(m => ({ kind: m.kind, at: m.at })),
        take
    };
}

/** RBJ biquad, in place. */
function filt(x: Float32Array, type: "hp" | "lp" | "shelf", f: number, q: number, db = 0) {
    const w = (2 * Math.PI * f) / SR,
        c = Math.cos(w),
        al = Math.sin(w) / (2 * q),
        A = 10 ** (db / 40),
        s = 2 * Math.sqrt(A) * al;
    const [b0, b1, b2, a0, a1, a2] =
        type === "hp"
            ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al]
            : type === "lp"
              ? [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al]
              : [
                    A * (A + 1 + (A - 1) * c + s),
                    -2 * A * (A - 1 + (A + 1) * c),
                    A * (A + 1 + (A - 1) * c - s),
                    A + 1 - (A - 1) * c + s,
                    2 * (A - 1 - (A + 1) * c),
                    A + 1 - (A - 1) * c - s
                ];
    const y = new Float32Array(x.length);
    let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
    for (let i = 0; i < x.length; i++) {
        const v = (b0! * x[i]! + b1! * x1 + b2! * x2 - a1! * y1 - a2! * y2) / a0!;
        x2 = x1;
        x1 = x[i]!;
        y2 = y1;
        y[i] = y1 = v;
    }
    return y;
}
const kw = (x: Float32Array) => filt(filt(x, "shelf", 1500, 0.71, 4), "hp", 38, 0.5);
/** A cheap phone: nothing under 500 Hz, little over 11 kHz, one speaker. */
const phone = (s: Shot) => {
    const m = new Float32Array(s.l.length);
    for (let i = 0; i < m.length; i++) m[i] = (s.l[i]! + s.r[i]!) / 2;
    return filt(filt(filt(m, "hp", 500, 0.54), "hp", 500, 1.31), "lp", 11000, 0.7);
};
const dB = (p: number) => 10 * Math.log10(Math.max(1e-12, p));
function windows(xs: Float32Array[], a: number, b: number, win: number, hop: number) {
    const out: number[] = [];
    for (let t = a; t + win <= b + 1e-9; t += hop) {
        let e = 0;
        const i0 = Math.floor(t * SR),
            i1 = Math.min(xs[0]!.length, Math.floor((t + win) * SR));
        for (const x of xs) for (let i = i0; i < i1; i++) e += x[i]! ** 2;
        out.push(dB(e / Math.max(1, i1 - i0)) - 0.69);
    }
    return out;
}
function fft(re: Float64Array, im: Float64Array) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let b = n >> 1;
        for (; j & b; b >>= 1) j ^= b;
        j ^= b;
        if (i < j) {
            [re[i], re[j]] = [re[j]!, re[i]!];
            [im[i], im[j]] = [im[j]!, im[i]!];
        }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const a = (-2 * Math.PI) / len;
        for (let i = 0; i < n; i += len)
            for (let k = 0; k < len / 2; k++) {
                const c = Math.cos(a * k),
                    s = Math.sin(a * k),
                    p = i + k,
                    q = p + len / 2,
                    xr = re[q]! * c - im[q]! * s,
                    xi = re[q]! * s + im[q]! * c;
                re[q] = re[p]! - xr;
                im[q] = im[p]! - xi;
                re[p] = re[p]! + xr;
                im[p] = im[p]! + xi;
            }
    }
}
export function spectrum(x: Float32Array, at: number, n = 4096) {
    const re = new Float64Array(n),
        im = new Float64Array(n),
        i0 = Math.floor(at * SR);
    for (let i = 0; i < n; i++)
        re[i] = (x[i0 + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    return Array.from({ length: n / 2 }, (_, i) => re[i]! ** 2 + im[i]! ** 2);
}
export function centroid(x: Float32Array, a: number, b: number) {
    let num = 0,
        den = 0;
    for (let t = a; t < b; t += 0.046)
        spectrum(x, t, 2048).forEach((p, i) => {
            num += p * i * (SR / 2048);
            den += p;
        });
    return den ? num / den : 0;
}
/** Strongest periodicity between lo and hi Hz. */
export function pitchAt(x: Float32Array, at: number, lo: number, hi: number, len = 0.12) {
    const i0 = Math.floor(at * SR),
        n = Math.floor(len * SR),
        r = (lag: number) => {
            let s = 0,
                e = 1e-9;
            for (let i = 0; i < n; i++) {
                s += x[i0 + i]! * x[i0 + i + lag]!;
                e += x[i0 + i + lag]! ** 2;
            }
            return s / Math.sqrt(e);
        };
    const from = Math.floor(SR / hi),
        vs = Array.from({ length: Math.ceil(SR / lo) - from }, (_, i) => r(from + i)),
        top = Math.max(...vs);
    // The first hill that is nearly as high as the highest: later ones are the same note an octave down.
    let i = vs.findIndex((x, j) => x > top * 0.9 && x >= (vs[j + 1] ?? 0) && x >= (vs[j - 1] ?? 0));
    if (i < 0) i = vs.indexOf(top);
    const lag = from + i,
        best = vs[i]!;
    const a = r(lag - 1),
        c = r(lag + 1),
        shift = (a - c) / (2 * (a - 2 * best + c) || 1);
    return SR / (lag + shift);
}
export function measure(s: Shot, from: number, to: number) {
    const L = kw(s.l),
        R = kw(s.r),
        P = phone(s),
        loud = windows([L, R], from, to, 0.2, 0.05),
        ph = windows([P], from, to, 0.2, 0.05),
        fine = windows([s.l, s.r], from, to, 0.02, 0.01),
        top = Math.max(...fine);
    let peak = 0,
        jump = 0;
    for (const x of [s.l, s.r])
        for (let i = 1; i < x.length; i++) {
            peak = Math.max(peak, Math.abs(x[i]!));
            jump = Math.max(jump, Math.abs(x[i]! - x[i - 1]!));
        }
    let lastLoud = fine.length;
    while (lastLoud && fine[lastLoud - 1]! < -48) lastLoud--;
    const mean = (xs: number[]) =>
        dB(xs.reduce((a, v) => a + 10 ** (v / 10), 0) / Math.max(1, xs.length));
    const pan = (() => {
        let l = 1e-12,
            r = 1e-12;
        for (let i = Math.floor(from * SR); i < Math.min(s.l.length, to * SR); i++) {
            l += s.l[i]! ** 2;
            r += s.r[i]! ** 2;
        }
        return dB(r / l);
    })();
    return {
        peak: +dB(peak ** 2).toFixed(1),
        loud: +Math.max(...loud).toFixed(1),
        mean: +mean(loud).toFixed(1),
        phone: +Math.max(...ph).toFixed(1),
        top: +top.toFixed(1),
        ends: +(lastLoud * 0.01).toFixed(2),
        centroid: Math.round(centroid(s.l, from, to)),
        pan: +pan.toFixed(1),
        jump: +jump.toFixed(2),
        live: s.live,
        peakLive: s.peakLive,
        env: fine
    };
}
/** Quietest `win` seconds between a and b, in dB. */
export const quietest = (s: Shot, a: number, b: number, win: number) =>
    Math.min(...windows([s.l, s.r], a, b, win, 0.02));

export async function moment(id: string, m: MomentId, sec = 4.5, n?: number) {
    return render(id, n ?? MOMENTS[m].n, MOMENTS[m].run, sec);
}

/** Loudness over time and a spectrogram, so that an eye can check what an ear can't here. */
export function picture(s: Shot, title: string, w = 460, h = 190) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }),
        g = c.getContext("2d")!,
        n = 2048,
        sec = s.l.length / SR,
        img = g.createImageData(w, h - 40);
    for (let x = 0; x < w; x++) {
        const p = spectrum(s.l, (x / w) * (sec - n / SR), n);
        for (let y = 0; y < h - 40; y++) {
            const f = 60 * (12000 / 60) ** (1 - y / (h - 40)),
                v = clampDb(dB(p[Math.min(n / 2 - 1, Math.round((f * n) / SR))]!) + 5),
                i = (y * w + x) * 4;
            img.data[i] = 255 * Math.min(1, v * 1.5);
            img.data[i + 1] = 255 * v ** 1.6;
            img.data[i + 2] = 60 + 160 * v ** 4;
            img.data[i + 3] = 255;
        }
    }
    g.fillStyle = "#111";
    g.fillRect(0, 0, w, h);
    g.putImageData(img, 0, 0);
    g.fillStyle = "#fff";
    windows([s.l, s.r], 0, sec, 0.02, sec / w).forEach((v, x) => {
        const k = Math.max(0, (v + 60) / 60) * 38;
        g.fillRect(x, h - k, 1, k);
    });
    g.font = "12px sans-serif";
    g.fillText(title, 5, 13);
    g.fillStyle = "#ffffff55";
    for (let t = 1; t < sec; t++) g.fillRect((t / sec) * w, 0, 1, h);
    return c;
}
const clampDb = (v: number) => Math.min(1, Math.max(0, (v + 45) / 75));
export { CREW, MOMENTS, roll, throwIt };
