/**
 * How the cast acts. An Actor has a set of channels (head turn, lids, jaw, hands...). Every frame the layers
 * below write targets into them (breathing, habit, fear, mood, gaze) and springs carry the body there.
 * It knows nothing about wood or cloth: each take reads the channels and moves its own bones.
 */
import { Object3D, Vector3 } from "three";

export const C = {
    yaw: 0,
    pitch: 1,
    roll: 2,
    eyeX: 3,
    eyeY: 4,
    /** 0 shut, 1 open, 1.4 popping out */ lidL: 5,
    lidR: 6,
    /** lower lids, pushed up by a smile */ low: 7,
    brow: 8,
    /** + angry, - worried */ frown: 9,
    jaw: 10,
    /** -1..1 */ smile: 11,
    /** sideways */ lean: 12,
    /** forward over the table */ bow: 13,
    /** up and down, whole body */ lift: 14,
    squash: 15,
    /** body turn */ twist: 16,
    sweat: 17,
    shake: 18,
    /** hand x y z pitch yaw roll curl point cover, left then right */ handL: 19,
    handR: 28
} as const;
const N = 37;
/** Spring speed (rad/s) and bounce (1 = none). */
const SPEED = new Float32Array(N).fill(13),
    DAMP = new Float32Array(N).fill(0.62);
const tune = (i: number, s: number, d: number) => {
    SPEED[i] = s;
    DAMP[i] = d;
};
tune(C.yaw, 11, 0.72);
tune(C.pitch, 12, 0.6);
tune(C.roll, 10, 0.5);
tune(C.eyeX, 42, 0.95);
tune(C.eyeY, 42, 0.95);
tune(C.lidL, 34, 0.8);
tune(C.lidR, 34, 0.8);
tune(C.low, 24, 0.9);
tune(C.brow, 22, 0.55);
tune(C.frown, 20, 0.7);
tune(C.jaw, 30, 0.6);
tune(C.smile, 18, 0.7);
tune(C.lean, 9, 0.5);
tune(C.bow, 10, 0.6);
tune(C.lift, 15, 0.48);
tune(C.squash, 19, 0.35);
tune(C.twist, 8, 0.75);
tune(C.sweat, 5, 1);
tune(C.shake, 12, 1);
for (const h of [C.handL, C.handR])
    for (let i = 0; i < 9; i++) tune(h + i, i < 3 ? 15 : 17, i < 3 ? 0.66 : 0.75);

export type Mood =
    | "laugh"
    | "gloat"
    | "shock"
    | "relief"
    | "betrayed"
    | "smug"
    | "bored"
    | "angry"
    | "sad"
    | "cheer"
    | "point"
    | "taunt"
    | "plead"
    | "innocent"
    | "clap"
    | "hello"
    | "poked"
    | "throw"
    | "brace"
    | "tug";
export const MOODS: Record<Mood, number> = {
    laugh: 2.4,
    gloat: 2.6,
    shock: 1.1,
    relief: 1.7,
    betrayed: 2.6,
    smug: 1.8,
    bored: 1.6,
    angry: 1.6,
    sad: 2.2,
    cheer: 4.5,
    point: 1.1,
    taunt: 2.2,
    plead: 1.8,
    innocent: 2.2,
    clap: 2.2,
    hello: 1.3,
    poked: 1.1,
    throw: 0.75,
    brace: 1.6,
    tug: 0.9
};

export interface Trait {
    /** 0 iron nerves .. 1 a wreck */ nervous: number;
    /** 0 kind .. 1 nasty */ mean: number;
    /** laughs per second */ laugh: number;
    habit: "yawn" | "scratch" | "tap" | "nails" | "hum" | "snap" | "peer" | "nod";
    /** resting face: lids, frown, smile */ rest: [number, number, number];
}
export const TRAITS: Trait[] = [
    { nervous: 0.35, mean: 1, laugh: 7, habit: "snap", rest: [0.86, 0.35, 0.35] },
    { nervous: 0.95, mean: 0.3, laugh: 11, habit: "peer", rest: [1.05, -0.25, 0] },
    { nervous: 0.55, mean: 0.45, laugh: 8, habit: "hum", rest: [0.95, -0.1, 0.6] },
    { nervous: 0.45, mean: 0.95, laugh: 9.5, habit: "nails", rest: [0.72, 0.3, 0.25] },
    { nervous: 0.25, mean: 0.4, laugh: 5, habit: "yawn", rest: [0.66, 0, 0.1] },
    { nervous: 0.8, mean: 0.5, laugh: 10, habit: "nod", rest: [0.98, -0.2, 0.7] },
    { nervous: 0.1, mean: 0.75, laugh: 6, habit: "tap", rest: [0.8, 0, 0.3] },
    { nervous: 0.65, mean: 0.25, laugh: 5.5, habit: "scratch", rest: [0.8, -0.35, 0] }
];

/** x y z pitch yaw roll curl point cover. x and the turns are mirrored for the left hand. */
type HandPose = readonly [number, number, number, number, number, number, number, number, number];
const REST: HandPose = [0.82, 0.13, 0.98, 0.05, 0.25, 0, 0.25, 0, 0],
    GRIP: HandPose = [0.95, 0.12, 0.86, 0.35, 0.1, 0, 0.75, 0, 0],
    COVER: HandPose = [0, 0, 0, -1.45, 2.95, 0.12, 0.05, 0, 1],
    FLAT_UP: HandPose = [1.35, 1.25, 0.5, -1.35, 0.2, -0.35, 0, 0, 0],
    BELLY: HandPose = [0.5, 0.5, 0.72, -0.2, 1.3, 0.3, 0.35, 0, 0],
    HEART: HandPose = [0.2, 0.62, 0.9, -0.5, 1.5, 0.3, 0.1, 0, 0],
    SKY: HandPose = [1.2, 2.4, 0.2, -1.5, 0, -0.35, 0.1, 0, 0],
    EARS: HandPose = [1.2, 1.75, 0.1, -1.4, 1.2, -0.3, 0, 0, 0],
    CHIN: HandPose = [0.3, 0.5, 1.15, -1.1, 2.5, 0.2, 0.7, 0, 0],
    PRAY: HandPose = [0.12, 0.75, 1.15, -1.1, 0.25, -1.4, 0, 0, 0],
    SLAP: HandPose = [0.85, 0.75, 1.0, -0.5, 0.2, 0, 0.1, 0, 0],
    BROW: HandPose = [0.35, 2.05, 1.05, -0.6, 1.5, 0.1, 0.1, 0, 0];

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (x: number, a: number, b: number) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
};
/** Lively noise, -1..1 */
const wob = (t: number, k: number) =>
    Math.sin(t * 1.3 + k * 7.1) * 0.6 + Math.sin(t * 2.17 + k * 3.7) * 0.4;

const local = new Vector3();
const ease2 = (x: number) => x * x * (3 - 2 * x);

export class Actor {
    readonly group = new Object3D();
    readonly v = new Float32Array(N);
    private s = new Float32Array(N);
    readonly t = new Float32Array(N);
    readonly trait: Trait;
    name = "";
    lives = 6;
    dead = false;
    mine = false;
    /** Ground truth from the table, set by the cast every frame. */
    fear = 0;
    /** How keen this one is to see somebody else fail. */
    keen = 0;
    /** The one everybody waits for. */
    onTurn = false;
    hide = 0;
    /** What the eyes are on, in the world. */
    readonly gaze = new Vector3(0, 0.4, 0);
    readonly moodAt = new Vector3();
    mood: Mood | null = null;
    private moodFrom = 0;
    private moodLen = 1;
    private next: { mood: Mood; at: Vector3 | null; from: number; len: number } | null = null;
    private blink = 1;
    private habitAt = 3;
    private flick = 0;
    private flickX = 0;
    private flickY = 0;
    /** Where the eyes sit, for hands that cover them: set by the take. */
    headY = 1.4;
    /** How far the face may turn from the audience, in radians. */
    maxTurn = 1.4;
    /** 1, or less for people who asked for less motion. */
    tremble = 1;
    /** Chin up, for faces under wide hats. */
    chin = 0.13;
    /** One hand on something: where (own space) and how firmly, 0..1. */
    readonly grab = new Vector3();
    grip = 0;
    readonly rnd: () => number;
    readonly seed: number;
    constructor(
        readonly id: string,
        readonly look: number,
        rnd: () => number
    ) {
        this.trait = TRAITS[look % 8]!;
        this.rnd = rnd;
        this.seed = look + 1;
        this.habitAt = 2 + rnd() * 7;
        this.blink = rnd() * 3;
    }
    /** Play a reaction. `at` is who or what it is about, `delay` in seconds lets a crowd ripple. */
    feel(mood: Mood, at: Vector3 | null, now: number, delay = 0, len = MOODS[mood]) {
        if (delay > 0) {
            this.next = { mood, at: at && at.clone(), from: now + delay, len };
            return;
        }
        this.mood = mood;
        this.moodFrom = now;
        this.moodLen = len;
        this.next = null;
        if (at) this.moodAt.copy(at);
        else this.moodAt.copy(this.gaze);
        if (mood === "shock") this.kick(C.squash, 2.4);
        if (mood === "poked") this.kick(C.squash, -5);
    }
    calm() {
        this.mood = this.next = null;
    }
    /** A shove on one channel. */
    kick(ch: number, speed: number) {
        this.s[ch]! += speed;
    }
    /** Skip the springs: used when jumping straight to a state. */
    snap() {
        this.v.set(this.t);
        this.s.fill(0);
    }
    private hand(side: 0 | 1, p: HandPose, w = 1) {
        const o = side ? C.handR : C.handL,
            m = side ? -1 : 1,
            T = this.t;
        for (let i = 0; i < 9; i++) {
            const q = i === 0 || i === 4 || i === 5 ? p[i]! * m : p[i]!;
            T[o + i] = lerp(T[o + i]!, q, w);
        }
    }
    private pointTo(p: Vector3, w: number, wag = 0) {
        this.toLocal(p);
        const a = clamp(Math.atan2(local.x, local.z), -2.2, 2.2),
            side = local.x < 0 ? 1 : 0,
            o = side ? C.handR : C.handL,
            T = this.t;
        const sx = side ? -1 : 1,
            far = Math.abs(a) > 1.2 ? 0.75 : 1;
        T[o] = lerp(T[o]!, sx * 0.55 + Math.sin(a) * 1.15, w);
        T[o + 1] = lerp(T[o + 1]!, 1.0 + wag * 0.1, w);
        T[o + 2] = lerp(T[o + 2]!, 0.45 + Math.cos(a) * 0.75 * far, w);
        T[o + 3] = lerp(T[o + 3]!, -0.08 + wag * 0.25, w);
        T[o + 4] = lerp(T[o + 4]!, a, w);
        T[o + 5] = lerp(T[o + 5]!, 0, w);
        T[o + 6] = lerp(T[o + 6]!, 1, w);
        T[o + 7] = lerp(T[o + 7]!, 1, w);
        T[o + 8] = lerp(T[o + 8]!, 0, w);
    }
    private toLocal(p: Vector3) {
        const g = this.group,
            c = Math.cos(g.rotation.y),
            s = Math.sin(g.rotation.y),
            x = p.x - g.position.x,
            z = p.z - g.position.z;
        local.set(x * c - z * s, p.y - g.position.y, x * s + z * c).divideScalar(g.scale.x);
        return local;
    }

    update(dt: number, now: number) {
        const T = this.t,
            tr = this.trait,
            k = this.seed;
        if (this.next && now >= this.next.from) {
            const n = this.next;
            this.next = null;
            this.feel(n.mood, n.at, now, 0, n.len);
        }
        // Layer 1: breathing and the resting face.
        T.fill(0);
        T[C.lidL] = T[C.lidR] = tr.rest[0] + 0.12;
        T[C.frown] = tr.rest[1];
        T[C.smile] = tr.rest[2];
        T[C.squash] = Math.sin(now * 1.7 + k * 2) * 0.014;
        T[C.lean] = wob(now * 0.42, k) * 0.045;
        T[C.roll] = wob(now * 0.5, k + 3) * 0.05;
        this.hand(0, REST);
        this.hand(1, REST);
        T[C.handL + 1]! += Math.max(0, wob(now * 0.7, k)) * 0.03;
        T[C.handR + 1]! += Math.max(0, wob(now * 0.7, k + 1)) * 0.03;
        const gaze = this.mood && this.usesMoodGaze() ? this.moodAt : this.gaze;
        let away = 0,
            up = 0,
            focus = 1;

        // Layer 2: small habits while nothing happens.
        const h = now - this.habitAt;
        if (h > 0 && !this.mood && this.fear < 0.3) {
            const len = 2.3,
                w = smooth(h, 0, 0.3) * (1 - smooth(h, len - 0.35, len));
            this.habit(h, w, now);
            if (tr.habit === "hum" || tr.habit === "yawn" || tr.habit === "nails") focus = 1 - w * 0.8;
            if (tr.habit === "nails") up = -0.5 * w;
            if (h > len) this.habitAt = now + 5 + this.rnd() * 9;
        }

        // Layer 3: being the one everybody looks at, being keen on somebody else's end, being afraid.
        if (this.onTurn && !this.dead) {
            T[C.lift]! += 0.13;
            T[C.bow]! += 0.05;
        }
        const e = this.keen;
        if (e > 0) {
            T[C.bow]! += 0.17 * e;
            T[C.smile]! = lerp(T[C.smile]!, 0.9, e * tr.mean);
            T[C.frown]! = lerp(T[C.frown]!, 0.7, e * tr.mean * 0.8);
            T[C.low]! += 0.5 * e * tr.mean;
            if (tr.mean > 0.6) {
                // rubbing hands
                const r = Math.sin(now * 9 + k) * 0.13;
                this.hand(0, PRAY, e);
                this.hand(1, PRAY, e);
                T[C.handL + 2]! += r * e;
                T[C.handR + 2]! -= r * e;
            }
        }
        const f = this.fear;
        if (f > 0.02) {
            const w = Math.min(1, f * 1.5);
            T[C.lidL]! = T[C.lidR]! = lerp(T[C.lidL]!, 1.22, w * 0.8);
            T[C.frown]! = lerp(T[C.frown]!, -1, w);
            T[C.brow]! += 0.55 * f;
            T[C.smile]! = lerp(T[C.smile]!, -0.75, w);
            T[C.squash]! -= 0.1 * f;
            T[C.lift]! -= smooth(f, 0.55, 1) * 0.42;
            T[C.shake]! = smooth(f, 0.3, 1);
            T[C.sweat]! = smooth(f, 0.4, 0.75);
            T[C.lean]! += wob(now * 2.4, k + 5) * 0.09 * f;
            this.hand(0, GRIP, w);
            this.hand(1, GRIP, w);
            // drumming fingers
            T[C.handL + 6]! += Math.max(0, Math.sin(now * 16 + k)) * 0.4 * f;
            T[C.handR + 6]! += Math.max(0, Math.sin(now * 14 + k * 2)) * 0.4 * f;
            if (f > 0.6) T[C.jaw]! += 0.13 + 0.11 * Math.sin(now * 41);
            // eyes jump about
            if (now > this.flick) {
                this.flick = now + 0.25 + this.rnd() * 0.9;
                const far = this.rnd() < 0.45 * f ? 1 : 0;
                this.flickX = (this.rnd() - 0.5) * 1.8 * far;
                this.flickY = (this.rnd() - 0.5) * 0.7 * far;
            }
            away += this.flickX * f;
            up += this.flickY * f;
        }
        if (this.hide > 0 && !this.mood) {
            // Cannot look. Peeks through the fingers now and then.
            const c = this.hide,
                peek = smooth(Math.sin(now * 1.15 + k * 2.4), 0.55, 0.8);
            this.hand(0, COVER, c);
            this.hand(1, COVER, c);
            T[C.handL + 1]! -= peek * 0.4 * c;
            T[C.handL]! += peek * 0.22 * c;
            T[C.lidL]! = lerp(T[C.lidL]!, 1.2 * peek, c);
            T[C.lidR]! = lerp(T[C.lidR]!, 0, c);
            T[C.pitch]! += 0.2 * c * (1 - peek);
            T[C.roll]! += 0.14 * c;
            away += 0.5 * c * (1 - peek) * (k % 2 ? 1 : -1);
        }

        // Layer 4: the mood of the moment.
        if (this.mood) {
            const s = now - this.moodFrom,
                L = this.moodLen,
                w = ease2(clamp(s / 0.12)) * (1 - ease2(clamp((s - L + 0.35) / 0.35)));
            if (s > L) this.mood = null;
            else this.act(this.mood, s, w, now);
        }

        if (this.grip > 0) {
            const o = this.grab.x < 0 ? C.handR : C.handL,
                w = this.grip;
            T[o] = lerp(T[o]!, this.grab.x, w);
            T[o + 1] = lerp(T[o + 1]!, this.grab.y, w);
            T[o + 2] = lerp(T[o + 2]!, this.grab.z, w);
            T[o + 3] = lerp(T[o + 3]!, -0.5, w);
            T[o + 4] = lerp(T[o + 4]!, this.grab.x < 0 ? 2.2 : -2.2, w);
            T[o + 6] = lerp(T[o + 6]!, 0.9, w);
            T[o + 7] = lerp(T[o + 7]!, 0, w);
            T[o + 8] = lerp(T[o + 8]!, 0, w);
        }

        // Layer 5: look at it. Eyes first, then the head, then the body.
        this.toLocal(gaze);
        let ty = clamp(Math.atan2(local.x, local.z), -2.7, 2.7) * focus + away;
        // Never upstage yourself: the face stays towards the audience and the eyes do the rest.
        const real = ty;
        if (!this.mine)
            ty = clamp(ty, -this.maxTurn - this.group.rotation.y, this.maxTurn - this.group.rotation.y);
        const tp =
            -clamp(Math.atan2(local.y - this.headY, Math.hypot(local.x, local.z)), -1, 0.9) * focus -
            up;
        const spin = clamp(ty - clamp(ty, -0.85, 0.85), -1.5, 1.5);
        T[C.twist]! += spin * 0.85;
        T[C.yaw]! += clamp((ty - spin * 0.85) * 0.72, -1.25, 1.25);
        T[C.pitch]! += tp * 0.42 - this.chin;
        // Eyes make up whatever the head has not reached yet.
        T[C.eyeX]! += clamp(
            (this.mine
                ? real
                : clamp(
                      real,
                      -this.maxTurn - 0.35 - this.group.rotation.y,
                      this.maxTurn + 0.35 - this.group.rotation.y
                  )) -
                this.v[C.yaw]! -
                this.v[C.twist]!,
            -0.62,
            0.62
        );
        T[C.eyeY]! += clamp(tp - this.v[C.pitch]!, -0.45, 0.5);

        T[C.shake]! *= this.tremble;
        // Blink.
        if (now > this.blink) {
            if (now > this.blink + 0.12) this.blink = now + (f > 0.5 ? 0.5 : 1.6) + this.rnd() * 3.2;
            else T[C.lidL] = T[C.lidR] = 0;
        }
        this.springs(dt);
    }
    private springs(dt: number) {
        const n = Math.min(12, Math.max(1, Math.ceil(dt / 0.012))),
            h = Math.min(dt / n, 0.02),
            { v, s, t } = this;
        for (let q = 0; q < n; q++)
            for (let i = 0; i < N; i++) {
                const w = SPEED[i]!;
                s[i]! += (w * w * (t[i]! - v[i]!) - 2 * DAMP[i]! * w * s[i]!) * h;
                v[i]! += s[i]! * h;
            }
    }
    private usesMoodGaze() {
        const m = this.mood;
        return m !== "relief" && m !== "bored" && m !== "innocent" && m !== "brace";
    }
    private habit(h: number, w: number, now: number) {
        const T = this.t;
        switch (this.trait.habit) {
            case "yawn":
                T[C.jaw]! += w * 0.95;
                T[C.lidL]! *= 1 - w;
                T[C.lidR]! *= 1 - w;
                T[C.pitch]! -= 0.35 * w;
                T[C.brow]! += 0.7 * w;
                this.hand(1, HEART, w * 0.8);
                T[C.handR + 1]! += 0.45 * w;
                break;
            case "scratch":
                this.hand(1, EARS, w);
                T[C.handR + 1]! += Math.sin(h * 26) * 0.09 * w;
                T[C.roll]! -= 0.25 * w;
                T[C.lidR]! *= 1 - 0.7 * w;
                break;
            case "tap":
                T[C.handR + 6]! += Math.max(0, Math.sin(h * 15)) * 0.7 * w;
                T[C.handR + 1]! += Math.max(0, Math.sin(h * 15)) * 0.09 * w;
                T[C.lidL]! *= 1 - 0.35 * w;
                T[C.lidR]! *= 1 - 0.35 * w;
                break;
            case "nails":
                this.hand(0, HEART, w);
                T[C.handL + 1]! += 0.35 * w;
                T[C.handL + 2]! += 0.2 * w;
                T[C.brow]! += 0.5 * w;
                T[C.handL + 5]! += Math.sin(h * 4) * 0.3 * w;
                break;
            case "hum":
                T[C.roll]! += Math.sin(h * 5.2) * 0.2 * w;
                T[C.lean]! += Math.sin(h * 5.2) * 0.1 * w;
                T[C.jaw]! += (0.18 + 0.12 * Math.sin(h * 10.4)) * w;
                T[C.lidL]! *= 1 - 0.8 * w;
                T[C.lidR]! *= 1 - 0.8 * w;
                break;
            case "snap":
                T[C.jaw]! += Math.max(0, Math.sin(h * 13)) * w * 0.8;
                T[C.pitch]! -= Math.max(0, Math.sin(h * 13)) * w * 0.12;
                break;
            case "peer":
                T[C.yaw]! += Math.sin(h * 2.8) * 0.8 * w;
                T[C.bow]! += 0.12 * w;
                T[C.lidL]! += 0.2 * w;
                T[C.roll]! += Math.sin(h * 5.6) * 0.18 * w;
                break;
            case "nod":
                T[C.lift]! += Math.abs(Math.sin(h * 6.5)) * 0.12 * w;
                T[C.roll]! += Math.sin(h * 6.5) * 0.12 * w;
                this.hand(0, FLAT_UP, w * 0.35);
                this.hand(1, FLAT_UP, w * 0.35);
                break;
        }
        void now;
    }
    private act(m: Mood, s: number, w: number, now: number) {
        const T = this.t,
            tr = this.trait;
        const lids = (x: number, q = 1) => {
            T[C.lidL] = lerp(T[C.lidL]!, x, w * q);
            T[C.lidR] = lerp(T[C.lidR]!, x, w * q);
        };
        const face = (frown: number, smile: number) => {
            T[C.frown] = lerp(T[C.frown]!, frown, w);
            T[C.smile] = lerp(T[C.smile]!, smile, w);
        };
        switch (m) {
            case "laugh":
            case "gloat": {
                const p = s * tr.laugh,
                    ha = Math.max(0, Math.sin(p * 2));
                lids(m === "gloat" ? 0.42 : 0.12);
                face(m === "gloat" ? 0.6 : -0.1, 1);
                T[C.low]! += 0.8 * w;
                T[C.jaw]! += (0.42 + 0.55 * ha) * w;
                T[C.pitch]! += (-0.42 + 0.14 * ha + (m === "gloat" ? 0.22 : 0)) * w;
                T[C.squash]! += (ha - 0.4) * 0.09 * w;
                T[C.lift]! += ha * 0.09 * w;
                T[C.roll]! += Math.sin(p * 0.5) * 0.14 * w;
                T[C.brow]! += 0.4 * w;
                if (m === "gloat") this.pointTo(this.moodAt, w, Math.sin(p * 1.0));
                else {
                    this.hand(0, BELLY, w);
                    this.hand(1, SLAP, w);
                    T[C.handR + 1]! -= Math.max(0, Math.sin(p)) * 0.62 * w;
                    T[C.handR + 3]! += Math.max(0, Math.sin(p)) * 0.5 * w;
                }
                if (m === "gloat") {
                    this.toLocal(this.moodAt);
                    this.hand(local.x < 0 ? 0 : 1, BELLY, w);
                }
                break;
            }
            case "shock":
                lids(1.4);
                face(-0.7, -0.6);
                T[C.brow]! += 1.1 * w;
                T[C.jaw]! += 1 * w;
                T[C.pitch]! -= 0.16 * w;
                T[C.lift]! += 0.16 * w * (1 - smooth(s, 0.1, 0.6));
                T[C.bow]! -= 0.2 * w;
                this.hand(0, FLAT_UP, w);
                this.hand(1, FLAT_UP, w);
                break;
            case "brace":
                lids(0.05);
                face(-0.6, -0.8);
                T[C.lift]! -= 0.3 * w;
                T[C.roll]! += 0.2 * w * (this.look % 2 ? 1 : -1);
                T[C.shake]! = w;
                this.hand(0, COVER, w);
                this.hand(1, COVER, w);
                break;
            case "tug": {
                // Pulling something off its own head.
                const side = this.grab.x < 0 ? -1 : 1,
                    p = Math.sin(s * 24);
                T[C.lidL] = lerp(T[C.lidL]!, side > 0 ? 0 : 0.7, w);
                T[C.lidR] = lerp(T[C.lidR]!, side < 0 ? 0 : 0.7, w);
                face(-0.4, -1);
                T[C.jaw]! += (0.35 + 0.15 * p) * w;
                T[C.roll]! -= side * (0.26 + 0.1 * p) * w;
                T[C.lean]! += side * 0.12 * w;
                T[C.pitch]! += 0.12 * w;
                T[C.squash]! += 0.05 * p * w;
                T[C.shake] = 0.8 * w;
                break;
            }
            case "relief": {
                const out = smooth(s, 0.1, 0.7);
                lids(s < 1 ? 0.05 : 0.6);
                face(-0.7, 0.8 * out);
                T[C.jaw]! += (s < 0.85 ? 0.35 : 0.1) * w;
                T[C.pitch]! -= 0.3 * w * (1 - out);
                T[C.squash]! += lerp(0.12, -0.15, out) * w;
                T[C.lift]! -= 0.06 * w;
                T[C.sweat] = 0;
                this.hand(1, BROW, w);
                T[C.handR]! += lerp(0.7, -0.6, smooth(s, 0.35, 0.95)) * w;
                break;
            }
            case "betrayed": {
                // First hurt, then "I will remember this".
                const hurt = 1 - smooth(s, 1.1, 1.5);
                lids(lerp(0.45, 1.32, hurt));
                face(lerp(1, -1, hurt), lerp(-0.5, -0.9, hurt));
                T[C.brow]! += lerp(-0.4, 0.8, hurt) * w;
                T[C.jaw]! += 0.75 * hurt * w * smooth(s, 0.05, 0.4);
                T[C.roll]! += lerp(-0.1, 0.24, hurt) * w;
                T[C.bow]! += lerp(0.22, -0.12, hurt) * w;
                this.hand(0, HEART, w * hurt);
                this.pointTo(this.moodAt, w * smooth(s, 1.2, 1.5), Math.sin(s * 13) * 0.7);
                break;
            }
            case "smug":
                lids(0.5);
                T[C.lidL]! -= 0.12 * w;
                face(0.35, 1);
                T[C.low]! += 0.4 * w;
                T[C.pitch]! -= 0.24 * w;
                T[C.roll]! += 0.16 * w;
                T[C.brow]! += 0.5 * w;
                T[C.lift]! += Math.abs(Math.sin(s * 7)) * 0.07 * w;
                this.hand(0, BELLY, w);
                this.hand(1, BELLY, w);
                break;
            case "bored": {
                // Rolls the eyes: nothing happened, what a pity.
                const r = clamp(s / 0.8) * Math.PI;
                T[C.eyeX]! += Math.cos(r) * 0.6 * w;
                T[C.eyeY]! -= Math.sin(r) * 0.75 * w;
                lids(0.8);
                face(0, -0.6);
                T[C.brow]! += 0.5 * Math.sin(r) * w;
                T[C.squash]! -= 0.09 * w * smooth(s, 0.4, 0.9);
                T[C.bow]! -= 0.14 * w;
                this.hand(1, CHIN, w * 0.9);
                break;
            }
            case "angry":
                lids(0.75);
                face(1, -0.8);
                T[C.brow]! -= 0.5 * w;
                T[C.jaw]! += (0.3 + 0.3 * Math.sin(s * 19)) * w;
                T[C.bow]! += 0.22 * w;
                T[C.shake]! = 0.5 * w;
                this.hand(0, SLAP, w);
                this.hand(1, SLAP, w);
                T[C.handL + 6] = T[C.handR + 6] = 1;
                T[C.handL + 1]! -= Math.max(0, Math.sin(s * 14)) * 0.6 * w;
                T[C.handR + 1]! -= Math.max(0, Math.sin(s * 14)) * 0.6 * w;
                break;
            case "sad":
                lids(0.55);
                face(-1, -1);
                T[C.pitch]! += 0.32 * w;
                T[C.squash]! -= 0.12 * w;
                T[C.roll]! += Math.sin(s * 2.4) * 0.12 * w;
                T[C.jaw]! += (0.1 + 0.08 * Math.sin(s * 17)) * w;
                break;
            case "cheer": {
                const b = Math.abs(Math.sin(s * 6.2));
                lids(b > 0.5 ? 0.2 : 1.1);
                face(-0.2, 1);
                T[C.low]! += 0.7 * w;
                T[C.jaw]! += (0.6 + 0.35 * b) * w;
                T[C.lift]! += b * 0.6 * w;
                T[C.squash]! += (b - 0.35) * 0.16 * w;
                T[C.roll]! += Math.sin(s * 6.2) * 0.22 * w;
                T[C.pitch]! -= 0.2 * w;
                this.hand(0, SKY, w);
                this.hand(1, SKY, w);
                T[C.handL]! += Math.sin(s * 12.4) * 0.25 * w;
                T[C.handR]! += Math.sin(s * 12.4) * 0.25 * w;
                T[C.handL + 6] = T[C.handR + 6] = 0.9;
                break;
            }
            case "point":
                face(0.7, 0.8);
                lids(0.75);
                T[C.brow]! += 0.3 * w;
                T[C.bow]! += 0.14 * w;
                T[C.jaw]! += 0.4 * w * (1 - smooth(s, 0.3, 0.6));
                this.pointTo(this.moodAt, w, Math.sin(s * 12) * 0.5 * smooth(s, 0.3, 0.5));
                break;
            case "taunt":
                face(0.2, 1);
                lids(s % 0.5 > 0.25 ? 1.2 : 0.5);
                T[C.jaw]! += 0.8 * w;
                T[C.roll]! += Math.sin(s * 13) * 0.24 * w;
                T[C.bow]! += 0.16 * w;
                this.hand(0, EARS, w);
                this.hand(1, EARS, w);
                T[C.handL + 4]! += Math.sin(s * 18) * 0.5 * w;
                T[C.handR + 4]! += Math.sin(s * 18) * 0.5 * w;
                break;
            case "plead":
                face(-1, -0.3);
                lids(1.3);
                T[C.brow]! += 0.9 * w;
                T[C.yaw]! += Math.sin(s * 11) * 0.3 * w;
                T[C.lift]! -= 0.16 * w;
                this.hand(0, PRAY, w);
                this.hand(1, PRAY, w);
                T[C.handL + 1]! += Math.sin(s * 11) * 0.08 * w;
                T[C.handR + 1]! += Math.sin(s * 11) * 0.08 * w;
                break;
            case "innocent": {
                // Whistles at the ceiling.
                const side = this.look % 2 ? 1 : -1;
                T[C.yaw]! += 0.6 * side * w;
                T[C.pitch]! -= 0.35 * w;
                T[C.eyeY]! -= 0.4 * w;
                T[C.eyeX]! += 0.4 * side * w;
                face(-0.5, 0);
                T[C.brow]! += 0.8 * w;
                T[C.jaw]! += (0.16 + 0.05 * Math.sin(s * 9)) * w;
                T[C.roll]! += Math.sin(s * 4.5) * 0.12 * w;
                T[C.handR + 6]! += Math.max(0, Math.sin(s * 12)) * 0.5 * w;
                break;
            }
            case "clap": {
                const c = Math.max(0, Math.sin(s * 8.5));
                lids(0.55);
                face(0.1, -0.1);
                this.hand(0, PRAY, w);
                this.hand(1, PRAY, w);
                T[C.handL]! += c * 0.45 * w;
                T[C.handR]! -= c * 0.45 * w;
                T[C.pitch]! += c * 0.06 * w;
                break;
            }
            case "hello":
                face(-0.3, 1);
                lids(1.15);
                T[C.brow]! += 0.5 * w;
                T[C.jaw]! += 0.45 * w * (s < 0.7 ? 1 : 0.2);
                this.hand(1, SKY, w * 0.85);
                T[C.handR]! += Math.sin(s * 15) * 0.3 * w;
                T[C.lift]! += Math.abs(Math.sin(s * 7)) * 0.12 * w;
                break;
            case "poked":
                face(s < 0.35 ? -0.5 : 0.8, -0.6);
                lids(s < 0.35 ? 0.1 : 1.1);
                T[C.jaw]! += 0.6 * w * (s < 0.4 ? 1 : 0.1);
                T[C.roll]! += 0.25 * w * (1 - smooth(s, 0.2, 0.6));
                break;
            case "throw":
                T[C.bow]! += (s < 0.16 ? -0.2 : 0.3) * w;
                this.hand(1, s < 0.16 ? SLAP : REST, w);
                T[C.handR + 1]! += (s < 0.16 ? 0.7 : 0.45) * w;
                T[C.handR + 2]! += (s < 0.16 ? -0.5 : 0.75) * w;
                T[C.jaw]! += 0.2 * w;
                break;
        }
        void now;
    }
}
