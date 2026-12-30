import { mod, near, TAU, type Seats } from "./seats.ts";

export interface TurnTo {
    ms: number;
    /** Extra whole turns on the way. */ laps?: number;
    /** 1 clockwise (turn order), -1 back, 0 whichever is shorter. */ dir?: 1 | -1 | 0;
    /** `drive` stops hard and overshoots, `glide` runs out like a wheel of fortune. */ feel?:
        | "drive"
        | "glide";
}
const feels = {
    // Ramps up over the first third, then full speed right into the stop: the spring turns that into overshoot.
    drive: (x: number) => (x < 0.35 ? (x * x) / 0.35 / 1.65 : (2 * x - 0.35) / 1.65),
    glide: (x: number) => (x < 0.12 ? x * x * 8.333 : 1 - (1 - x) ** 2 / 0.88)
};

/**
 * One heavy thing that turns to face players. The whole lab hangs on this number: the table, the lamp and the hand
 * all just read `angle`. Angles match Seat.angle, unwrapped, so it always knows which way round it went.
 */
export class Turner {
    angle = Math.PI / 2;
    speed = 0;
    /** Spring: stiffness in rad/s and damping ratio. Heavy = low. */
    stiff = 24;
    damp = 0.5;
    /** Called whenever it sweeps past a player. */
    onPass?: (id: string, speed: number) => void;
    private goal = this.angle;
    private on: string | null = null;
    private plan: {
        from: number;
        to: number;
        id: string;
        t: number;
        o: TurnTo;
        done: () => void;
    } | null = null;
    constructor(private seats: Seats) {}
    get facing() {
        return this.plan?.id ?? this.on;
    }
    get moving() {
        return this.plan !== null || Math.abs(this.speed) > 0.4;
    }
    snap(id: string | null) {
        this.stop();
        this.on = id;
        if (this.seats.has(id)) this.goal = this.seats.angle(id);
        this.angle = this.goal;
        this.speed = 0;
    }
    /** Resolves when it gets there. It may still be swinging out. */
    turnTo(id: string, o: TurnTo): Promise<void> {
        this.stop();
        const from = this.goal,
            a = this.seats.angle(id),
            ahead = mod(a - from + 0.02) - 0.02;
        const way =
            o.dir === 0
                ? near(a, from) - from
                : o.dir === -1
                ? ahead - (ahead > 0.02 ? TAU : 0)
                : ahead;
        const to = from + way + (o.laps ?? 0) * TAU * (o.dir || Math.sign(way) || 1);
        this.on = id;
        return new Promise(done => (this.plan = { from, to, id, t: 0, o, done }));
    }
    /** Follow a hand or a remote aim. */
    hold(angle: number) {
        this.stop();
        this.on = null;
        this.goal = near(angle, this.goal);
    }
    /** Turn by an amount, for dragging. */
    nudge(by: number) {
        this.stop();
        this.on = null;
        this.goal += by;
    }
    /** Shove it without changing where it wants to be. */
    kick(speed: number) {
        this.speed += speed;
    }
    private stop() {
        this.plan?.done();
        this.plan = null;
    }
    update(dt: number, ids: string[]) {
        const before = this.angle,
            n = Math.max(1, Math.ceil(dt * 120)),
            h = dt / n;
        for (let i = 0; i < n; i++) {
            const p = this.plan;
            if (p) {
                p.t += (h * 1000) / p.o.ms;
                const end = this.seats.has(p.id) ? near(this.seats.angle(p.id), p.to) : p.to;
                this.goal = p.from + (end - p.from) * feels[p.o.feel ?? "drive"](Math.min(1, p.t));
                if (p.t >= 1) {
                    this.plan = null;
                    p.done();
                }
            } else if (this.seats.has(this.on)) this.goal = near(this.seats.angle(this.on), this.goal);
            this.speed +=
                (this.stiff ** 2 * (this.goal - this.angle) - 2 * this.damp * this.stiff * this.speed) *
                h;
            this.angle += this.speed * h;
        }
        if (this.onPass && Math.abs(this.angle - before) < TAU)
            for (const id of ids) {
                const a = near(this.seats.angle(id), before);
                if (id !== this.facing && (a - before) * (a - this.angle) < 0)
                    this.onPass(id, this.speed);
            }
    }
}
