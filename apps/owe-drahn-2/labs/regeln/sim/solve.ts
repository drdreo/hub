/**
 * Win chances when everybody plays only for themselves and nobody errs, by value iteration over
 * (lives of every seat, count). Seats are rotated so that seat 0 always has the turn.
 * This is a compact twin of the rules in ../rules.ts; solve.test.ts plays its policy through the real rules to compare.
 */
export interface Opt {
    lives?: number;
    /** Most lives a player can hold. */ cap?: number;
    /** After a safe roll that leaves the count at `push` or more you may roll again. What surviving earns: */
    push?: number;
    prize?: "point" | "steal" | "swap";
    /** Leaving the count on exactly 15 costs everyone else a life (never their last). */ exact?: boolean;
    /** Burn a life to throw the count, as it stands, at someone, instead of turning it down. "up" = only at
     *  someone with more lives than you. */ throwIt?: "anyone" | "up";
    /** Whoever dies hands the count they died from to a random survivor. */ inherit?: boolean;
    sweeps?: number;
}
export type Vec = number[];
export interface Solved {
    n: number;
    sweeps: number;
    /** Win chance per seat with seat 0 on turn. */ V(lives: Vec, count: number): Vec;
    /** Win chance of the player on turn for each option (-1 = not allowed). throwTo: per seat. */
    ask(lives: Vec, count: number): { roll: number; owe: number; throwTo: Vec };
    /** After turning it down: seat 0 = roll yourself, seat k = hand it over. */ hand(lives: Vec): Vec;
    /** After a safe roll: let go or push. */ after(
        lives: Vec,
        count: number
    ): { pass: number; push: number };
    /** After surviving a push: value of aiming at seat k. */ aim(lives: Vec, count: number): Vec;
}
const LIM = 15,
    OWE = 10;
export function solve(n: number, o: Opt = {}): Solved {
    const cap = o.cap ?? o.lives ?? 6,
        M = cap + 1,
        size = M ** n,
        W = LIM + 1;
    const V = new Float64Array(size * W * n);
    const pow = Array.from({ length: n }, (_, i) => M ** (n - 1 - i));
    const zero = (): Vec => new Array<number>(n).fill(0);
    /** Add w * value of the position where seat k has the turn, in the caller's seat order. */
    const at = (L: Vec, k: number, c: number, out: Vec, w: number) => {
        let p = 0;
        for (let i = 0; i < n; i++) p += L[(i + k) % n]! * pow[i]!;
        p = (p * W + c) * n;
        for (let i = 0; i < n; i++) out[(i + k) % n]! += w * V[p + i]!;
    };
    const val = (L: Vec, k: number, c: number) => {
        const v = zero();
        at(L, k, c, v, 1);
        return v;
    };
    const next = (L: Vec) => {
        for (let k = 1; k < n; k++) if (L[k]! > 0) return k;
        return 0;
    };
    const add = (out: Vec, v: Vec, w: number) => {
        for (let i = 0; i < n; i++) out[i]! += w * v[i]!;
    };
    const top = (vs: (Vec | null)[]) => {
        let r: Vec | null = null;
        for (const v of vs) if (v && (!r || v[0]! > r[0]! + 1e-9)) r = v;
        return r!;
    };
    const top0 = (vs: (Vec | null)[]) => (vs.some(Boolean) ? top(vs) : null);
    const dead = (L: Vec, c: number, out: Vec, w: number) => {
        const D = [0, ...L.slice(1)],
            left = D.flatMap((x, i) => (x ? [i] : []));
        if (left.length === 1) out[left[0]!]! += w;
        else if (o.inherit) for (const k of left) at(D, k, c, out, w / left.length);
        else at(D, next(D), 0, out, w);
    };
    const hit = (L: Vec, c: number) =>
        o.exact && c === LIM ? L.map((x, i) => (i && x > 1 ? x - 1 : x)) : L;
    const seats = [...Array(n).keys()];
    const aims = (L: Vec, c: number) =>
        seats.map(k => {
            if (!k || !L[k]) return null;
            if (o.prize === "point") return val(L, k, c);
            const S = L.slice();
            if (o.prize === "swap") {
                if (L[k]! <= L[0]!) return null;
                [S[0], S[k]] = [L[k]!, L[0]!];
                return val(S, next(S), c);
            }
            if (L[k]! < 2) return null;
            S[k]!--;
            S[0] = Math.min(cap, S[0]! + 1);
            return val(S, next(S), c);
        });
    const aimed = (L: Vec, c: number) => {
        const a = aims(L, c);
        return a.some(Boolean) ? top(a) : val(L, next(L), c);
    };
    const rolled = (L: Vec, c: number, then: (L: Vec, t: number) => Vec) => {
        const out = zero();
        for (let d = 1; d <= 6; d++) {
            const t = c + (d === 3 ? 0 : d);
            if (t > LIM) dead(L, c, out, 1 / 6);
            else add(out, then(hit(L, t), t), 1 / 6);
        }
        return out;
    };
    const loot = (L: Vec) =>
        L.some((x, k) => k && x > (o.prize === "swap" ? L[0]! : o.prize === "steal" ? 1 : 0));
    const pass = (L: Vec, c: number) => val(L, next(L), c);
    const push = (L: Vec, c: number) => rolled(L, c, aimed);
    const roll = (L: Vec, c: number) =>
        rolled(L, c, (H, t) =>
            o.push !== undefined && t >= o.push && loot(H) ? top([pass(H, t), push(H, t)]) : pass(H, t)
        );
    const hands = (L: Vec) => seats.map(k => (!k ? roll(L, 0) : L[k] ? val(L, k, 0) : null));
    const burn = (L: Vec) => [L[0]! - 1, ...L.slice(1)];
    const throws = (L: Vec, c: number) =>
        seats.map(k =>
            k && L[k] && (o.throwIt === "anyone" || L[k]! > L[0]!) ? val(burn(L), k, c) : null
        );
    const may = (L: Vec, c: number) => c >= OWE && L[0]! > 1;

    const order: Vec[] = [];
    for (let i = 0; i < size; i++) {
        const L = zero();
        for (let k = n - 1, x = i; k >= 0; k--, x = Math.floor(x / M)) L[k] = x % M;
        if (L[0] && L.filter(x => x).length >= 2) order.push(L);
    }
    const sum = (L: Vec) => L.reduce((a, b) => a + b, 0);
    order.sort((a, b) => sum(a) - sum(b));
    let sweeps = 0;
    for (let worst = 1; worst > 1e-7 && sweeps < (o.sweeps ?? 400); sweeps++) {
        worst = 0;
        for (const L of order)
            for (let c = LIM; c >= 0; c--) {
                const v = may(L, c)
                    ? top([roll(L, c), top(hands(burn(L))), ...(o.throwIt ? [top0(throws(L, c))] : [])])
                    : roll(L, c);
                let p = 0;
                for (let i = 0; i < n; i++) p += L[i]! * pow[i]!;
                p = (p * W + c) * n;
                for (let i = 0; i < n; i++) {
                    worst = Math.max(worst, Math.abs(V[p + i]! - v[i]!));
                    V[p + i] = v[i]!;
                }
            }
    }
    const first = (vs: (Vec | null)[]) => vs.map(v => v?.[0] ?? -1);
    return {
        n,
        sweeps,
        V: (L, c) => val(L, 0, c),
        ask: (L, c) => ({
            roll: roll(L, c)[0]!,
            owe: may(L, c) ? top(hands(burn(L)))[0]! : -1,
            throwTo: may(L, c) && o.throwIt ? first(throws(L, c)) : L.map(() => -1)
        }),
        hand: L => first(hands(L)),
        after: (L, c) => ({ pass: pass(L, c)[0]!, push: push(L, c)[0]! }),
        aim: (L, c) => first(aims(L, c))
    };
}
