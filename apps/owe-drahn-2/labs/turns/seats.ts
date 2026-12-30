import { Vector3 } from "three";
import type { Ctx, Seat } from "../../src/stage/act.ts";
import { ease } from "../../src/stage/clock.ts";
import { TABLE } from "../../src/stage/stage.ts";

export const TAU = Math.PI * 2;
/** `a` moved by whole turns until it is as close as possible to `ref`. */
export const near = (a: number, ref: number) => a + Math.round((ref - a) / TAU) * TAU;
export const mod = (a: number) => ((a % TAU) + TAU) % TAU;
export const dirOf = (angle: number, r = 1, y = 0) =>
    new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

/**
 * Seats that can move. Installs itself as `ctx.seat`, so every act that asks for a seat follows along.
 * With two players left it slides them to face each other and pushes the dead to the flanks.
 */
export class Seats {
    private now = new Map<string, number>();
    private goal = new Map<string, number>();
    private run = 0;
    constructor(private ctx: Ctx) {
        ctx.seat = id => this.seat(id);
    }
    private mine() {
        return Math.max(
            0,
            this.ctx.view().players.findIndex(p => p.id === this.ctx.me())
        );
    }
    private plan() {
        const ps = this.ctx.view().players,
            n = ps.length,
            m = this.mine(),
            order = ps.map((_, k) => ps[(k + m) % n]!),
            alive = order.filter(p => p.lives > 0),
            out = new Map<string, number>();
        order.forEach((p, k) => out.set(p.id, Math.PI / 2 + (k / n) * TAU));
        if (alive.length === 2 && n > 2) {
            const [a, b] = alive.map(p => order.indexOf(p)) as [number, number];
            // I'm in it: my rival sits straight across. I'm watching: left against right, me at the net.
            const fixed: [number, number][] =
                a === 0
                    ? [
                          [0, 0.25],
                          [b, 0.75],
                          [n, 1.25]
                      ]
                    : [
                          [0, 0.25],
                          [a, 0.5],
                          [b, 1],
                          [n, 1.25]
                      ];
            for (let f = 0; f + 1 < fixed.length; f++) {
                const [i0, t0] = fixed[f]!,
                    [i1, t1] = fixed[f + 1]!;
                for (let i = i0; i < i1; i++)
                    out.set(order[i]!.id, (t0 + ((i - i0) / (i1 - i0)) * (t1 - t0)) * TAU);
            }
        }
        return out;
    }
    /** Move everybody to where they belong. 0 ms = at once. */
    arrange(ms = 0) {
        this.goal = this.plan();
        const run = ++this.run,
            from = new Map([...this.goal].map(([id, a]) => [id, this.now.get(id) ?? a]));
        const put = (k: number) => {
            if (run !== this.run) return;
            this.now = new Map(
                [...this.goal].map(([id, a]) => [id, from.get(id)! + (a - from.get(id)!) * k])
            );
        };
        if (!ms) return (put(1), Promise.resolve());
        put(0);
        return this.ctx.clock.tween(ms, put, ease.inOut);
    }
    has(id: string | null): id is string {
        return id !== null && this.now.has(id);
    }
    angle(id: string) {
        return this.now.get(id) ?? Math.PI / 2;
    }
    seat(id: string): Seat {
        const angle = this.angle(id),
            inward = dirOf(angle, -1);
        const pos = dirOf(angle, TABLE.seatRadius);
        // Everybody moves up a little on an upright phone.
        if (this.ctx.stage.camera.aspect < 0.7) pos.x *= 0.92;
        return { angle, pos, inward };
    }
    private ring() {
        const ps = this.ctx.view().players,
            m = this.mine(),
            r = ps.map((_, k) => this.angle(ps[(k + m) % ps.length]!.id));
        return { r: [...r, (r[0] ?? 0) + TAU], m, n: Math.max(1, ps.length) };
    }
    /** A direction as a place in the turn order (2.5 = between player 2 and 3). Means the same on every screen. */
    toPlace(angle: number) {
        const { r, m, n } = this.ring(),
            a = r[0]! + mod(angle - r[0]!);
        let k = 0;
        while (k < n - 1 && a >= r[k + 1]!) k++;
        return (k + (a - r[k]!) / Math.max(1e-6, r[k + 1]! - r[k]!) + m) % n;
    }
    toAngle(place: number) {
        const { r, m, n } = this.ring(),
            p = (((place - m) % n) + n) % n,
            k = Math.min(n - 1, Math.floor(p));
        return r[k]! + (p - k) * (r[k + 1]! - r[k]!);
    }
    /** Closest player to a direction among `ids`, and how far off it is. */
    closest(angle: number, ids: string[]) {
        let best: { id: string; off: number } | null = null;
        for (const id of ids) {
            const off = Math.abs(near(this.angle(id), angle) - angle);
            if (!best || off < best.off) best = { id, off };
        }
        return best;
    }
}
