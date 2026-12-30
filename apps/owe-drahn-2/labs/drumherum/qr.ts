/** A small QR encoder: bytes, error correction M, versions 1 to 10 (213 characters). */
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
    BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const mul = (x: number, y: number) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11d) ^ (((y >>> i) & 1) * x);
    return z & 255;
};
function remainder(data: number[], degree: number) {
    const gen: number[] = Array(degree).fill(0);
    gen[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < degree; j++) gen[j] = mul(gen[j]!, root) ^ (gen[j + 1] ?? 0);
        root = mul(root, 2);
    }
    const r: number[] = Array(degree).fill(0);
    for (const b of data) {
        const f = b ^ r.shift()!;
        r.push(0);
        gen.forEach((g, i) => (r[i]! ^= mul(g, f)));
    }
    return r;
}
const rawBits = (v: number) => {
    let n = (16 * v + 128) * v + 64;
    if (v >= 2) {
        const a = Math.floor(v / 7) + 2;
        n -= (25 * a - 10) * a - 55;
        if (v >= 7) n -= 36;
    }
    return n;
};
const aligns = (v: number) => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2,
        size = v * 4 + 17,
        step = Math.floor((v * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    return [6, ...Array.from({ length: n - 1 }, (_, i) => size - 7 - step * (n - 2 - i))];
};

/** Rows of dark (true) and light modules, without the quiet zone. */
export function qr(text: string): boolean[][] {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1;
    const room = (v: number) => Math.floor(rawBits(v) / 8) - ECC[v]! * BLOCKS[v]!;
    while (room(v) * 8 < 4 + (v < 10 ? 8 : 16) + bytes.length * 8)
        if (++v > 10) throw new Error("Too long for this QR code.");
    // Data bits, padded.
    const bits: number[] = [];
    const put = (x: number, n: number) => {
        for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1);
    };
    put(4, 4);
    put(bytes.length, v < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    const cap = room(v) * 8;
    put(0, Math.min(4, cap - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
    const data = Array.from({ length: cap / 8 }, (_, i) =>
        parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2)
    );
    // Error correction, interleaved.
    const nb = BLOCKS[v]!,
        total = Math.floor(rawBits(v) / 8),
        short = nb - (total % nb),
        len = Math.floor(total / nb),
        blocks: { d: number[]; e: number[] }[] = [];
    for (let i = 0, k = 0; i < nb; i++) {
        const n = len - ECC[v]! + (i < short ? 0 : 1),
            d = data.slice(k, k + n);
        k += n;
        blocks.push({ d, e: remainder(d, ECC[v]!) });
    }
    const out: number[] = [];
    for (let i = 0; i <= len; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]!);
    for (let i = 0; i < ECC[v]!; i++) for (const b of blocks) out.push(b.e[i]!);

    const size = v * 4 + 17,
        grid = () => Array.from({ length: size }, () => Array<boolean>(size).fill(false)),
        m = grid(),
        fixed = grid();
    const set = (x: number, y: number, on: boolean) => {
        if (x < 0 || y < 0 || x >= size || y >= size) return;
        m[y]![x] = on;
        fixed[y]![x] = true;
    };
    for (let i = 0; i < size; i++) {
        set(6, i, i % 2 === 0);
        set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [
        [3, 3],
        [size - 4, 3],
        [3, size - 4]
    ] as const)
        for (let dy = -4; dy <= 4; dy++)
            for (let dx = -4; dx <= 4; dx++) {
                const d = Math.max(Math.abs(dx), Math.abs(dy));
                set(cx + dx, cy + dy, d !== 2 && d !== 4);
            }
    const al = aligns(v);
    al.forEach((x, i) =>
        al.forEach((y, j) => {
            const last = al.length - 1;
            if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
            for (let dy = -2; dy <= 2; dy++)
                for (let dx = -2; dx <= 2; dx++)
                    set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        })
    );
    const format = (mask: number) => {
        let rem = mask; // level M is 00
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        const b = ((mask << 10) | rem) ^ 0x5412,
            bit = (i: number) => ((b >>> i) & 1) !== 0;
        for (let i = 0; i <= 5; i++) set(8, i, bit(i));
        set(8, 7, bit(6));
        set(8, 8, bit(7));
        set(7, 8, bit(8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
        set(8, size - 8, true);
    };
    format(0);
    if (v >= 7) {
        let rem = v;
        for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const b = (v << 12) | rem;
        for (let i = 0; i < 18; i++) {
            const on = ((b >>> i) & 1) !== 0,
                a = size - 11 + (i % 3),
                c = Math.floor(i / 3);
            set(a, c, on);
            set(c, a, on);
        }
    }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let k = 0; k < size; k++)
            for (let j = 0; j < 2; j++) {
                const x = right - j,
                    y = ((right + 1) & 2) === 0 ? size - 1 - k : k;
                if (fixed[y]![x] || i >= out.length * 8) continue;
                m[y]![x] = ((out[i >>> 3]! >>> (7 - (i & 7))) & 1) !== 0;
                i++;
            }
    }
    const masks: ((x: number, y: number) => boolean)[] = [
        (x, y) => (x + y) % 2 === 0,
        (_x, y) => y % 2 === 0,
        x => x % 3 === 0,
        (x, y) => (x + y) % 3 === 0,
        (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
        (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
        (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
        (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
    ];
    const flip = (k: number) => {
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) if (!fixed[y]![x] && masks[k]!(x, y)) m[y]![x] = !m[y]![x];
    };
    const penalty = () => {
        let p = 0,
            dark = 0;
        const lines = [
            ...m.map(r => r.map(c => (c ? "1" : "0")).join("")),
            ...m.map((_, x) => m.map(r => (r[x] ? "1" : "0")).join(""))
        ];
        for (const l of lines) {
            for (const run of l.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2;
            p += 40 * (l.match(/(?=00001011101|10111010000)/g)?.length ?? 0);
        }
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const c = m[y]![x];
                if (c) dark++;
                if (x && y && c === m[y - 1]![x] && c === m[y]![x - 1] && c === m[y - 1]![x - 1])
                    p += 3;
            }
        return p + 10 * Math.floor(Math.abs(dark / size / size - 0.5) * 20);
    };
    let best = 0,
        low = Infinity;
    for (let k = 0; k < 8; k++) {
        flip(k);
        format(k);
        const p = penalty();
        if (p < low) [low, best] = [p, k];
        flip(k);
    }
    flip(best);
    format(best);
    return m;
}
