/** The table with the boxes and the matchbook: where everything lies, how it moves, how it is drawn. */
import type { Game } from "../games";
import { write } from "../print/letters";
import { chance, inside, oval, poly, Print, rect, star, type Draw } from "../print/print";
import {
    apply,
    between,
    clamp,
    place,
    Spring,
    times,
    turn,
    turnX,
    turnY,
    turnZ,
    type Matrix,
    type Turn,
    type Vec
} from "../print/space";
import { TILT } from "../print/tilt";
import { bitsOf, type Bits } from "./bits";
import { FAN, Inside } from "./inside";
import { drawBack, drawFront, drawSeal, labelOf, rgb, type Rgb } from "./labels";
import { Skin, type Look, type Stage } from "./stage";
import { TABLE } from "./theme";
import type { Pose, Start, Way } from "./way";

/** Height of a box, its width is 1 and its length 1.5. There is a scene in it, so it is deeper than for matches. */
const THICK = 0.4;
const LONG = 1.5;
/** The lens over the table, compared to half of the long side of the window. */
const LENS = 4.4;
/** Where you look from when nothing is tilted. The scenes are composed for this view. */
const REST = -Math.tan(TILT);

/** The drawer in the sleeve, in widths of the box. It is much deeper than the box looks. */
const TRAY = { width: 0.95, length: 1.46, wall: 0.034, deep: 0.95 };
/** Thickness of the sleeve. */
const CARD = 0.03;

const CLOSED = [Skin.front, Skin.back, Skin.strike, Skin.strike, Skin.drawer, Skin.drawer];
const STILL: Turn = [0, 0, 0, 1];
const DICE = Array<number>(6).fill(Skin.pips);

interface Spot {
    x: number;
    y: number;
    size: number;
    yaw: number;
    z: number;
    /** Lies in a pile at the edge, because it does not fit the wish. */
    away: boolean;
}

export class Box {
    readonly x = new Spring(0, 130, 19);
    readonly y = new Spring(0, 130, 19);
    readonly z = new Spring(0, 260, 21);
    readonly yaw = new Spring(0, 90, 12);
    readonly tipX = new Spring(0, 160, 15);
    readonly tipY = new Spring(0, 160, 15);
    readonly roll = new Spring(0, 74, 13);
    readonly size = new Spring(100, 150, 22);
    /** How far the ink plates have slipped since the last knock. */
    readonly jolt = new Spring(0, 420, 11);
    spot: Spot = { x: 0, y: 0, size: 100, yaw: 0, z: 0, away: false };
    /** Seconds the label has played so far. */
    played = 0;
    playUntil = 0;
    front: WebGLTexture | undefined;
    back: WebGLTexture | undefined;
    frontPx = 0;
    readonly look: Look;
    private readonly slip: number[];
    delay = 0;
    /** It was dropped, so the table shakes where it lands. */
    dropped = false;
    beat = 0;

    readonly inside: Inside;

    constructor(
        stage: Stage,
        readonly game: Game,
        readonly index: number
    ) {
        this.inside = new Inside(stage, game, index);
        const label = labelOf(game);
        this.look = {
            paper: rgb(label.paper),
            inks: label.inks.map(rgb) as [Rgb, Rgb, Rgb],
            tint: rgb(label.tray),
            seed: 0,
            slip: [0, 0, 0, 0, 0, 0],
            shade: 1
        };
        const random = chance(index * 13 + 5);
        this.look.seed = random();
        this.slip = Array.from({ length: 6 }, () => (random() - 0.5) * 0.011);
        this.slip[2] = 0;
        this.slip[3] = 0;
    }
    get springs() {
        return [
            this.x,
            this.y,
            this.z,
            this.yaw,
            this.tipX,
            this.tipY,
            this.roll,
            this.size,
            this.jolt
        ];
    }
    /** Things that fly out of it, on the graphics chip. */
    flying: (Bits & { sheets: WebGLTexture[] }) | undefined;
    get turned(): Turn {
        return turn(turnZ(this.yaw.at), turnX(this.tipX.at), turnY(this.tipY.at + this.roll.at));
    }
    get middle(): Vec {
        const high = THICK * this.size.at * 0.5;
        // A box that turns needs room below it.
        const stand = Math.abs(Math.sin(this.roll.at)) * this.size.at * 0.36;
        return [this.x.at, this.y.at, this.z.at + high + stand];
    }
    ready(shade: number) {
        const k = 1 + this.jolt.at;
        this.look.slip = this.slip.map(
            (v, i) => v * k + this.jolt.at * [0.004, -0.003, 0, 0, -0.004, 0.003][i]!
        ) as Look["slip"];
        this.look.front = this.front;
        this.look.back = this.back;
        this.look.shade = shade;
        this.look.peek = this.inside.peek.layers ? this.inside.peek : undefined;
        return this.look;
    }
}

interface Cell {
    text: string;
    on: boolean;
    /** The text before, while the new one rolls in. */
    was?: string;
    roll: number;
}
const MARK = { width: 0.66, weight: 0.2, round: 1, gap: 0.12 };
const WHEEL = { width: 0.58, weight: 0.185, round: 0.75, gap: 0.12 };
const CELLS = [1.32, 1.08, 1.08, 0.86];

export class Table {
    boxes: Box[];
    view: Matrix = place([0, 0, -1000], STILL, 1);
    long = 1000;
    /** Which match burns: 1 = lit, falls to 0 when it is blown out. */
    fires = Array.from({ length: 6 }, () => new Spring(0, 210, 17));
    burnt = Array.from({ length: 6 }, () => false);
    cells: Cell[] = ["", "", "", ""].map(text => ({ text, on: false, roll: 1 }));
    book = { x: 0, y: 0, width: 300, flap: 48, match: 58, pitch: 46 };
    area = { left: 0, top: 0, width: 100, height: 100 };
    pan = new Spring(0, 200, 28);
    panMost = 0;
    /** 1 = everything but the active box lies in the dark. */
    readonly dim = new Spring(0, 90, 19);
    /** The matchbook slides out of the picture. */
    readonly bookOut = new Spring(0, 130, 21);
    active: Box | undefined;
    private readonly seal: WebGLTexture | undefined;
    /** The eye wanders a little, and it follows the mouse or the hand that holds the phone. */
    eye: [number, number] = [0, 0];
    private readonly sheet = document.createElement("canvas");
    private flap: WebGLTexture | undefined;
    private readonly match: [WebGLTexture, WebGLTexture];
    private readonly glow: WebGLTexture;
    private readonly mark: WebGLTexture;
    /** Soft dark below every box, so that also a yellow one stands out from the table. */
    private readonly soft: WebGLTexture;
    private markAt: { x: number; y: number; width: number } | undefined;
    private flapOld = true;
    private smoke: { x: number; y: number; age: number; seed: number }[] = [];

    constructor(
        readonly stage: Stage,
        games: Game[]
    ) {
        this.boxes = games.map((game, i) => new Box(stage, game, i));
        const sealed = games.find(game => !game.url);
        if (sealed)
            this.seal = this.paint(640, 960, ctx => {
                ctx.scale(6.4, 6.4);
                drawSeal(ctx, sealed);
            });
        const matchstick = (burnt: boolean) =>
            this.paint(60, 200, ctx => {
                const lay = (c: string, d: Draw) => {
                    ctx.fillStyle = c;
                    d(ctx);
                };
                lay("#f0d9a8", rect(21, 24, 18, 176));
                lay("#cda871", rect(33, 24, 6, 176));
                if (burnt) lay("#33231d", poly(21, 24, 39, 24, 39, 78, 34, 66, 29, 84, 24, 68, 21, 76));
                lay(burnt ? "#2b2320" : "#c93420", oval(30, 24, 18, 23));
                lay(
                    burnt ? "#443833" : "#ea6a4c",
                    inside(c => c.ellipse(30, 24, 18, 23, 0, 0, 7), poly(6, 0, 24, 0, 20, 46, 6, 46))
                );
            });
        this.match = [matchstick(false), matchstick(true)];
        this.glow = this.paint(256, 256, ctx => star(128, 128, 126, 0.94, 15)(ctx));
        // The name of the place is cut out of the card, you see the dark below it.
        this.mark = this.paint(600, 130, ctx => {
            const name = (dy: number) => write(ctx, "drdreo", 300 + dy * 0.6, 8 + dy, 112, MARK);
            const [edge, dark, light] = TABLE.mark;
            ctx.fillStyle = edge;
            name(2.5);
            ctx.fillStyle = dark;
            name(0);
            ctx.globalCompositeOperation = "source-atop";
            ctx.fillStyle = light;
            name(11);
        });
        this.soft = this.paint(128, 192, ctx => {
            ctx.shadowColor = "#000";
            ctx.shadowBlur = 17;
            ctx.shadowOffsetX = 300;
            ctx.fillRect(18 - 300, 18, 92, 156);
        });
    }

    private paint(width: number, height: number, draw: Draw, texture?: WebGLTexture) {
        this.sheet.width = Math.round(width);
        this.sheet.height = Math.round(height);
        draw(this.sheet.getContext("2d", { willReadFrequently: true })!);
        return this.stage.upload(this.sheet, texture);
    }
    private print(width: number, height: number, draw: (p: Print) => void, texture?: WebGLTexture) {
        return this.paint(
            width,
            height,
            ctx => {
                ctx.fillStyle = "#000";
                ctx.fillRect(0, 0, width, height);
                draw(new Print(ctx));
            },
            texture
        );
    }

    /** Prints the label sharp enough for the size at which the box is seen. Returns true if it had to work. */
    label(box: Box, size: number, again = false) {
        const steps = [128, 192, 256, 320, 400, 512, 640, 800];
        const px = steps.find(step => step >= size * this.stage.dpr * 0.94) ?? 800;
        if (!again && box.frontPx >= px) return false;
        box.frontPx = again ? Math.max(px, box.frontPx > px * 1.6 ? 0 : box.frontPx) : px;
        const width = box.frontPx;
        const draw = (p: Print) => {
            p.ctx.scale(width / 100, width / 100);
            drawFront(p, box.game, box.played, box.inside.outline);
        };
        box.front = this.print(width, width * LONG, draw, box.front);
        return true;
    }
    backside(box: Box) {
        if (box.back) return;
        const width = 640;
        box.back = this.print(width, width * LONG, p => {
            p.ctx.scale(width / 100, width / 100);
            drawBack(p, box.game);
        });
    }

    /** Cuts what will fly out of the box. */
    fill(box: Box) {
        if (box.flying) return;
        const what = bitsOf(box.game);
        const sheets = what.bits.map(bit =>
            this.paint(112, 112, ctx => {
                ctx.translate(56, 56);
                ctx.scale(54, 54);
                for (const [colour, draw] of bit) {
                    ctx.fillStyle = ctx.strokeStyle = colour;
                    draw(ctx);
                }
            })
        );
        box.flying = { ...what, sheets };
    }

    // Between the window and the table.
    toScreen(at: Vec): [number, number, number] {
        const [x, y, z] = apply(this.view, at);
        const k = this.long / -z;
        return [this.stage.width / 2 + x * k, this.stage.height / 2 - y * k, k];
    }
    toTable(sx: number, sy: number, high = 0): [number, number] {
        const dx = (sx - this.stage.width / 2) / this.long;
        const dy = (this.stage.height / 2 - sy) / this.long;
        const [c, s] = [Math.cos(TILT), Math.sin(TILT)];
        // The ray in table space: the eye sits at (0, -long * sin, long * cos).
        const d = [dx, dy * c + s, dy * s - c] as const;
        const eye = [0, -this.long * s, this.long * c] as const;
        const k = (high - eye[2]) / d[2];
        return [eye[0] + d[0] * k, eye[1] + d[1] * k];
    }

    resize(width: number, height: number, shown: number, safe: { top: number; bottom: number }) {
        const { stage } = this;
        if (stage.width !== width || stage.height !== height) {
            stage.resize(width, height, [width * 1.4 + 200, height * 1.5 + 200]);
            this.long = (LENS * Math.max(width, height)) / 2;
            this.view = place([0, 0, -this.long], turnX(-TILT), 1);
            const half = Math.max(width, height) / 2;
            stage.light = [-half * 0.9, half * 1.15, -this.long + half * 1.9];
            this.flapOld = true;
        }
        const large = width > 900 && height > 760;
        const wide = Math.min(width - 20, large ? 660 : 540);
        const flap = large ? 58 : 48;
        const match = large ? 78 : height < 460 ? 50 : 60;
        const y = shown - Math.max(10, safe.bottom) - flap;
        this.book = {
            x: (width - wide) / 2,
            y,
            width: wide,
            flap,
            match,
            pitch: Math.min(large ? 72 : 56, (wide - 12) / 6)
        };
        const top = 10 + safe.top;
        const side = Math.max(10, Math.min(60, width * 0.026));
        this.area = { left: side, top, width: width - side * 2, height: y - match - 20 - top };
    }

    /** Lays the boxes that fit as large as possible, the others in piles at the far edge. */
    layout(fits: (box: Box) => boolean, instant = false) {
        const inside = this.boxes.filter(fits);
        const rest = this.boxes.filter(box => !fits(box));
        let { top, height } = this.area;
        const { left, width } = this.area;
        const grid = (n: number, h: number) => {
            let best = { cols: 1, size: 0 };
            for (let cols = 1; cols <= n; cols++) {
                const size = Math.min(
                    (width * 0.97) / cols / 1.14,
                    h / Math.ceil(n / cols) / (LONG + 0.2)
                );
                if (size > best.size) best = { cols, size };
            }
            return best;
        };
        const usual = Math.min(grid(this.boxes.length, height).size, 330);
        if (rest.length) {
            const small = clamp(usual * 0.8, 40, 92);
            const most = Math.max(1, Math.floor((width + 6) / (small * 1.24)));
            const piles = Math.min(most, rest.length);
            const high = small * LONG;
            // Only the lower part of them looks into the picture.
            const y = top - 10 + high * 0.02;
            rest.forEach((box, i) => {
                const pile = i % piles;
                const level = Math.floor(i / piles);
                const random = chance(box.index + 91);
                const x =
                    left + width / 2 + (pile - (piles - 1) / 2) * Math.min(small * 1.5, width / piles);
                const [tx, ty] = this.toTable(x + (random() - 0.5) * 7, y + (random() - 0.5) * 9);
                box.spot = {
                    x: tx,
                    y: ty,
                    size: small,
                    yaw: (random() - 0.5) * 0.24,
                    z: level * THICK * small,
                    away: true
                };
            });
            const used = high * 0.55 + 12;
            top += used;
            height -= used;
        }
        let { cols, size } = grid(inside.length, height);
        size = Math.min(size, 330, Math.max(usual * 1.7, 150));
        this.panMost = 0;
        const least = 38;
        if (size < least) {
            size = least;
            cols = Math.floor(width / (least * 1.14));
            this.panMost = Math.ceil(inside.length / cols) * size * (LONG + 0.2) - height;
        }
        const rows = Math.ceil(inside.length / cols);
        const cell = [Math.min(width / cols, size * 1.42), size * (LONG + 0.2)] as const;
        const stepY = this.panMost ? cell[1] : Math.min(height / rows, size * (LONG + 0.42));
        const free = rows * cols - inside.length;
        this.markAt = undefined;
        inside.forEach((box, i) => {
            const row = Math.floor(i / cols);
            const last = row === rows - 1;
            const random = chance(box.index + 3);
            const inRow = last && rows > 1 ? cols - free : last ? inside.length : cols;
            // With one free place the last row stays on the grid, the name of the place is burnt in there.
            const span = last && free === 1 && rows > 1 ? cols : inRow;
            const x =
                left +
                width / 2 +
                ((i % cols) - (span - 1) / 2) * cell[0] +
                (random() - 0.5) * size * 0.07;
            const middle = this.panMost
                ? top + cell[1] / 2
                : top + height / 2 - ((rows - 1) / 2) * stepY;
            const y = middle + row * stepY + (random() - 0.5) * size * 0.08;
            const [tx, ty] = this.toTable(x, y);
            const k = this.toScreen([tx, ty, 0])[2];
            box.spot = {
                x: tx,
                y: ty,
                size: size / k,
                yaw: (random() - 0.5) * 0.13,
                z: 0,
                away: false
            };
        });
        if (free === 1 && rows > 1 && !rest.length && size > 90) {
            const x = left + width / 2 + ((cols - 1) / 2) * cell[0];
            const [tx, ty] = this.toTable(x, top + height / 2 + ((rows - 1) / 2) * stepY);
            this.markAt = { x: tx, y: ty, width: size * 0.82 };
        }
        this.pan.goal = clamp(this.pan.goal, 0, this.panMost);
        for (const box of this.boxes) {
            if (box === this.active && !instant) continue;
            const far = Math.hypot(box.x.at - box.spot.x, box.y.at - box.spot.y);
            // Boxes jump over each other on their way.
            if (!instant && far > box.spot.size * 0.5) box.z.speed += 330 + 60 * (box.index % 5);
            this.rest(box, instant);
        }
    }

    /** Sends a box to its place. */
    rest(box: Box, instant = false) {
        const { spot } = box;
        const to: [Spring, number][] = [
            [box.x, spot.x],
            [box.y, spot.y + (spot.away ? 0 : this.pan.at)],
            [box.z, spot.z],
            [box.yaw, spot.yaw],
            [box.tipX, 0],
            [box.tipY, 0],
            [box.roll, Math.round(box.roll.at / (Math.PI * 2)) * Math.PI * 2],
            [box.size, spot.size]
        ];
        for (const [spring, value] of to) {
            if (instant) spring.jump(value);
            else spring.goal = value;
        }
    }

    /** Where a box is on the window, for its link. */
    onScreen(x: number, y: number, z: number, size: number) {
        const [sx, sy, k] = this.toScreen([x, y, z + THICK * size]);
        return { x: sx, y: sy, width: size * k, height: size * LONG * k * Math.cos(TILT) };
    }

    knock(box: Box, force: number) {
        box.jolt.speed += force * 90;
        for (const other of this.boxes) {
            if (other === box || other.spot.away) continue;
            const far = Math.hypot(other.x.at - box.x.at, other.y.at - box.y.at) / box.spot.size;
            if (far > 2.6) continue;
            const push = force * (1 - far / 2.6);
            other.z.speed += push * 190;
            other.yaw.speed += push * (other.index % 2 ? 1 : -1) * 0.9;
            other.jolt.speed += push * 40;
        }
    }

    ignite(count: number) {
        this.fires.forEach((fire, i) => {
            const goal = i < count ? 1 : 0;
            if (fire.goal === 1 && !goal) {
                const { x, y } = this.matchAt(i);
                for (let k = 0; k < 3; k++) this.smoke.push({ x, y, age: -k * 0.13, seed: i * 3 + k });
                this.burnt[i] = true;
            }
            fire.goal = goal;
            if (goal && fire.at < 0.02) fire.at = -0.16 * i;
        });
    }
    tell(index: number, text: string, on: boolean) {
        const cell = this.cells[index]!;
        if (cell.text === text && cell.on === on) return;
        cell.was = cell.text;
        cell.text = text;
        cell.on = on;
        cell.roll = index === 3 || !cell.was ? 1 : 0;
        this.flapOld = true;
    }

    /** Without motion: everything is where it wants to be. */
    settle() {
        const loose = [
            this.dim,
            this.bookOut,
            this.pan,
            ...this.fires,
            ...this.boxes.flatMap(box => box.springs)
        ];
        for (const spring of loose) spring.jump(spring.goal);
        for (const cell of this.cells) {
            if (cell.roll < 1) this.flapOld = true;
            cell.roll = 1;
        }
        this.smoke = [];
    }

    /** Moves everything on. Returns true when the picture has changed. */
    step(dt: number, now: number) {
        let moves = false;
        if (dt >= 1) {
            // Without motion everything is at its place at once.
            const others = [this.dim, this.bookOut, this.pan, ...this.fires];
            for (const spring of [...this.boxes.flatMap(box => box.springs), ...others]) {
                if (spring.at !== spring.goal || spring.speed) moves = true;
                spring.jump(spring.goal);
            }
        }
        const steps = Math.max(1, Math.ceil(dt / 0.009));
        for (const box of this.boxes) {
            if (box.delay > 0) {
                box.delay -= dt;
                continue;
            }
            const before = box.z.speed;
            for (let i = 0; i < steps; i++) {
                for (const spring of box.springs) {
                    const fine =
                        spring === box.x || spring === box.y || spring === box.z || spring === box.size
                            ? 0.05
                            : 0.0006;
                    if (spring.step(dt / steps, fine)) moves = true;
                }
                // The table is hard.
                const floor = box.spot.z;
                if (box.z.at < floor && box.z.speed < 0) {
                    const hit = -box.z.speed;
                    box.z.at = floor;
                    box.z.speed = hit > 90 ? hit * 0.24 : 0;
                    if (hit > 200 && box.dropped) this.knock(box, Math.min(1, hit / 2600));
                    box.dropped = false;
                }
            }
            if (before) moves = true;
            if (now < box.playUntil && Math.cos(box.roll.at) > 0) {
                const beat = Math.floor(now * 10);
                if (beat !== box.beat) {
                    box.beat = beat;
                    box.played += 0.1;
                    this.label(box, Math.min(box.size.at, 190), true);
                    moves = true;
                }
            }
        }
        for (const spring of [this.dim, this.bookOut, this.pan])
            if (spring.step(dt, 0.002)) moves = true;
        for (const fire of this.fires) if (fire.step(dt, 0.004)) moves = true;
        for (const cell of this.cells) {
            if (cell.roll < 1) {
                cell.roll = Math.min(1, cell.roll + dt * 4.5);
                this.flapOld = moves = true;
            }
        }
        for (const puff of this.smoke) puff.age += dt;
        if (this.smoke.length) moves = true;
        this.smoke = this.smoke.filter(puff => puff.age < 0.9);
        return moves;
    }
    get burning() {
        return this.fires.some(fire => fire.goal > 0);
    }

    matchAt(i: number) {
        const { book } = this;
        const gone = this.bookOut.at * (book.flap + book.match + 40);
        const x = book.x + book.width / 2 + (i - 2.5) * book.pitch;
        return { x, y: book.y + gone - book.match };
    }

    private drawBook(now: number, dark: Rgb) {
        const { stage, book } = this;
        if (this.bookOut.at > 0.98) return;
        const gone = this.bookOut.at * (book.flap + book.match + 40);
        const beat = Math.floor(now * 9);
        const k = this.toScreen([0, this.toTable(0, book.y)[1], 0])[2];
        const spot = (sx: number, sy: number, z: number, turned = 0) =>
            times(this.view, place([...this.toTable(sx, sy, z), z], turnZ(turned), 1));
        const long = (book.match + 14) / k;
        const wide = long * 0.3;
        // Light first, it lies on the wood.
        this.fires.forEach((fire, i) => {
            if (fire.at <= 0.02) return;
            const { x, y } = this.matchAt(i);
            const size = (150 + Math.sin(beat * 1.9 + i * 2) * 7) * clamp(fire.at, 0, 1.2);
            stage.flat(spot(x, y - 6, 0.6, beat * 0.4 + i), size, size, {
                kind: 1,
                texture: this.glow,
                tint: TABLE.glow,
                alpha: 0.07,
                light: true
            });
        });
        const lean = (i: number) => Math.sin(i * 12.3) * 0.055;
        for (let i = 0; i < 6; i++) {
            const { x, y } = this.matchAt(i);
            const texture = this.match[this.burnt[i] || this.fires[i]!.at > 0.5 ? 1 : 0];
            stage.flat(spot(x + 4, y + long / 2 + 5, 0.5, lean(i)), wide, long, {
                kind: 1,
                texture,
                tint: rgb(TABLE.shadow),
                alpha: 0.42
            });
        }
        for (let i = 0; i < 6; i++) {
            const { x, y } = this.matchAt(i);
            const texture = this.match[this.burnt[i] || this.fires[i]!.at > 0.5 ? 1 : 0];
            stage.flat(spot(x, y + long / 2, 6, lean(i)), wide, long, { texture, tint: dark });
        }
        this.fires.forEach((fire, i) => {
            if (fire.at <= 0.02) return;
            const { x, y } = this.matchAt(i);
            // Flares up and settles.
            const size = 46 * clamp(fire.at + Math.max(0, fire.speed) * 0.05, 0, 1.7);
            stage.flat(spot(x, y + 14 - size / 2, 12), size * 0.72, size, {
                kind: 2,
                fire: [rgb("#ee5f27"), rgb("#f5bd3e"), rgb("#fbf0d4")],
                beat: beat + i * 3
            });
        });
        for (const puff of this.smoke) {
            if (puff.age < 0) continue;
            const a = puff.age / 0.9;
            const size = 9 + a * 20;
            const x = puff.x + Math.sin(a * 5 + puff.seed) * 6;
            stage.flat(spot(x, puff.y - a * 46, 14, puff.seed), size, size, {
                kind: 1,
                texture: this.glow,
                tint: [0.96, 0.92, 0.84],
                alpha: 0.75 * (1 - a)
            });
        }

        if (this.flapOld) this.printFlap();
        const w = book.width / k;
        const h = book.flap / k;
        const thick = 9;
        const at = spot(book.x + book.width / 2, book.y + gone + book.flap / 2, thick / 2);
        const shade = dark[0];
        const look: Look = {
            paper: rgb("#f4e8cf"),
            inks: [rgb("#dd3a22"), rgb("#1d181a"), rgb("#f3b41f")],
            tint: rgb("#e7d6b4"),
            seed: 0.3,
            slip: [0.0006, 0.004, 0, 0, 0, 0],
            front: this.flap,
            shade
        };
        const table = this.table(book.x + book.width / 2, book.y + gone + book.flap / 2, thick / 2);
        stage.shadows(this.view, 0, false, 0.42, cast => cast(table, [w, h, thick]));
        stage.clearDepth();
        stage.solid(at, [w, h, thick], [Skin.front, 5, 5, 5, 5, 5], look);
    }
    private table(sx: number, sy: number, z: number) {
        return place([...this.toTable(sx, sy, z), z], STILL, 1);
    }

    /** The cover of the matchbook: what you wish for, printed on small wheels. */
    private printFlap() {
        this.flapOld = false;
        const { width, flap } = this.book;
        const { dpr } = this.stage;
        const total = CELLS.reduce((a, b) => a + b);
        this.flap = this.print(
            width * dpr,
            flap * dpr,
            p => {
                p.ctx.scale(dpr, dpr);
                p.ink(0, rect(0, 0, width, flap - 9)).ink(1, rect(0, flap - 9, width, 9));
                for (let y = 0; y < 3; y++) {
                    p.cut(1, ctx => {
                        for (let x = 0; x < width / 4; x++)
                            rect(x * 4 + (y % 2) * 2, flap - 7.4 + y * 2.4, 1.2, 1.2)(ctx);
                    });
                }
                let left = 0;
                this.cells.forEach((cell, i) => {
                    const w = (CELLS[i]! / total) * width;
                    const box: Draw = ctx => ctx.rect(left, 0, w, flap - 9);
                    if (cell.on) p.solo(2, inside(box, rect(left + 4, 4, w - 8, flap - 17)));
                    const height = Math.min(flap * 0.27, width / 27);
                    const y = (flap - 9 - height) / 2;
                    const eased = 1 - (1 - cell.roll) ** 3;
                    const put = (text: string, dy: number) => {
                        const draw: Draw = inside(box, ctx =>
                            write(ctx, text, left + w / 2, y + dy, height, WHEEL)
                        );
                        if (cell.on) p.cut("all", draw).ink(1, draw);
                        else p.cut("all", draw);
                    };
                    if (cell.was !== undefined && cell.roll < 1) put(cell.was, -eased * 34);
                    put(cell.text, (1 - eased) * 34);
                    if (i)
                        p.cut("all", ctx => {
                            for (let d = 5; d < flap - 14; d += 5) rect(left - 0.6, d, 1.2, 2.4)(ctx);
                        });
                    left += w;
                });
            },
            this.flap
        );
    }
    /** Left edge and width of the four parts of the cover, for the buttons. */
    get cellRects() {
        const total = CELLS.reduce((a, b) => a + b);
        let left = this.book.x;
        return CELLS.map(part => {
            const width = (part / total) * this.book.width;
            left += width;
            return { left: left - width, width };
        });
    }

    /** Draws everything. In a dive it returns how the front lies, for the canvas with the scene. */
    draw(now: number, dive?: { box: Box; way: Way }): Pose | undefined {
        const { stage } = this;
        stage.begin();
        for (const box of this.boxes) this.lookInto(box);
        // Once the drawer fills the window nobody sees the table any more.
        if (!dive || dive.way.c < dive.way.rimless) this.drawTable(now, dive);
        return dive && this.drawDive(dive.box, dive.way);
    }

    /** How the eye looks into a box that lies like this. */
    private lookInto(box: Box) {
        const at = times(this.view, this.modelOf(box));
        const { hole } = box.inside.peek;
        const size = box.size.at;
        const [x, y, z] = apply(at, [hole[0] * size, -hole[1] * size, (THICK / 2) * size]);
        // The view in the space of the box: its axes are the columns of the matrix.
        const along = (i: number) => at[i]! * x + at[i + 1]! * y + at[i + 2]! * z;
        const into = Math.min(-0.2 * -z, along(8));
        const ray: [number, number] = [along(0) / -into, -along(4) / -into];
        // Boxes at the side show more of their inner side, as if you were close.
        ray[0] += (x / -z) * 1.1 + this.eye[0];
        ray[1] += (-y / -z) * 0.7 + this.eye[1];
        box.inside.look(ray, [0, REST]);
        box.inside.peek.open = false;
    }

    modelOf(box: Box) {
        return place(box.middle, box.turned, 1);
    }

    private drawTable(now: number, dive: { box: Box; way: Way } | undefined) {
        const { stage } = this;
        const diving = dive?.box;
        const lift = dive?.way.lift ?? 0;
        // The table comes along a little on the way in.
        const come = dive ? clamp(dive.way.c) * 0.42 + lift * 0.035 : 0;
        const [cx, cy] = dive ? dive.way.camera : [0, 0];
        const view = times(place([-cx * 0.6, cy * 0.6, come * this.long], STILL, 1), this.view);
        stage.lens(this.long, this.long * 0.1, this.long * 2.4);
        const shade = 1 - 0.42 * this.dim.at;
        const dark: Rgb = [shade, shade * (1 - 0.05 * this.dim.at), shade * (1 - 0.02 * this.dim.at)];
        stage.table(view, dark);
        const { markAt } = this;
        if (markAt) {
            const at = times(view, place([markAt.x, markAt.y, 0.3], turnZ(-0.05), 1));
            stage.flat(at, markAt.width, (markAt.width * 130) / 600, {
                texture: this.mark,
                tint: dark
            });
        }
        const size = (box: Box): [number, number, number] => [
            box.size.at,
            box.size.at * LONG,
            box.size.at * THICK
        ];
        const raised = (box: Box) =>
            box.z.at > box.size.at * 0.12 || Math.abs(Math.sin(box.roll.at)) > 0.05;
        const shown = this.boxes.filter(box => box.delay <= 0 && box !== diving);
        const low = shown.filter(box => !raised(box) || box.spot.away);
        const high = shown.filter(box => !low.includes(box));
        for (const box of shown) {
            if (raised(box) || (box.spot.away && box.spot.z > 0)) continue;
            const at = times(view, place([box.x.at, box.y.at, 0.2], turnZ(box.yaw.at), 1));
            stage.flat(at, box.size.at * 1.5, box.size.at * LONG * 1.31, {
                kind: 1,
                texture: this.soft,
                tint: rgb(TABLE.shadow),
                alpha: 0.9
            });
        }
        stage.shadows(view, 0, false, 0.54, cast => {
            for (const box of shown) cast(this.modelOf(box), size(box));
        });
        // The higher the box, the weaker its shadow.
        const weak = diving ? (1 - lift) ** 1.5 : 1;
        if (diving && lift < 1)
            stage.shadows(view, 0, false, 0.54 * weak, cast =>
                cast(this.pose(diving, lift), size(diving))
            );
        const solid = (box: Box, k: number) => {
            const at = times(view, this.modelOf(box));
            const light = box === this.active ? 1 : k;
            stage.solid(at, size(box), CLOSED, box.ready(light), !raised(box));
            if (!box.game.url) this.drawSeal(at, box.size.at, light);
        };
        stage.clearDepth();
        for (const box of low) solid(box, shade);
        this.drawBook(now, dark);
        if (high.length || diving) {
            const lowest = low.find(box => !box.spot.away)?.size.at ?? 0;
            stage.shadows(view, lowest * THICK, true, 0.42 * weak, cast => {
                for (const box of high) cast(this.modelOf(box), size(box));
                if (diving && lift < 1) cast(this.pose(diving, lift), size(diving));
            });
        }
        stage.clearDepth();
        for (const box of high) solid(box, shade);
    }

    /** Its shadow stays on the table while it comes up. */
    private pose(box: Box, lift: number): Matrix {
        const [x, y, z] = box.middle;
        return place(
            [x * (1 - lift * 0.5), y * (1 - lift * 0.5), z + lift * this.long * 0.3],
            box.turned,
            1
        );
    }

    /** Where the way into a box begins. */
    startOf(box: Box): Start {
        const { hole } = box.inside.peek;
        const size = box.size.at;
        const at = times(this.view, this.modelOf(box));
        const [x, y, z] = apply(at, [hole[0] * size, -hole[1] * size, (THICK / 2) * size]);
        const k = this.long / -z;
        return { x: x * k, y: -y * k, r: hole[2] * size * k };
    }
    /** How wide a box is when it opens before the eye. */
    get openSize() {
        const { width, height } = this.stage;
        return Math.min(width * 0.84, (height * 0.84) / LONG, 560);
    }
    /** Where the hole is when the box stands straight before the eye. */
    openAt(box: Box): Start {
        const { hole } = box.inside.peek;
        const size = this.openSize;
        return { x: hole[0] * size, y: hole[1] * size, r: hole[2] * size };
    }

    /** The box on its way: its drawer, its sleeve and what flies out. The scene itself is on the canvas below. */
    private drawDive(box: Box, way: Way): Pose {
        const { stage, long } = this;
        const { peek } = box.inside;
        const { c, lift, slide, slammed } = way;
        const { x, y, r } = way.start;
        const [camX, camY] = way.camera;
        const turned = between(turn(turnX(-TILT), box.turned), STILL, lift);
        const size = r / peek.hole[2];
        const m = place([0, 0, 0], turned, 1);
        const left = 1 - lift;
        const { ray, sway } = peek;
        peek.ray = [ray[0] * left, ray[1] * left];
        peek.sway = [sway[0] * left, sway[1] * left];
        peek.open = true;
        // Before the eye the far side of the front looks smaller, on the table it only looks thick.
        peek.fan = [((camX - x) / r) * lift, ((camY - y) / r) * lift, FAN * (1 + lift)];
        const gap = long * (1 - c);
        const pose: Pose = { axes: [m[0]! * r, -m[1]! * r, -m[4]! * r, m[5]! * r], sway: peek.sway };
        const lamp = stage.light;
        stage.light = [lamp[0], lamp[1], 100];
        stage.lens(long, long * 0.006, long * 3);
        // The hit of the sleeve pushes the box away from the eye for a moment.
        const hit = slammed < 0 ? 0 : Math.exp(-slammed * 16) * Math.sin(slammed * 46) * 0.05 * size;
        // The middle of the front of the box.
        const front = times(
            place([x - camX, camY - y - hit, -gap - Math.abs(hit) * 2], turned, 1),
            place([-peek.hole[0] * size, peek.hole[1] * size, 0], STILL, 1)
        );
        const put = (px: number, py: number, pz: number, t: Turn = STILL) =>
            times(front, place([px * size, py * size, pz * size], t, 1));
        stage.clearDepth();
        const deep = TRAY.deep * clamp(slide * 5);
        const { width, length, wall } = TRAY;
        if (slide <= 0) {
            stage.flat(put(0, 0, -0.004), size * 0.97, size * LONG * 0.98, { kind: 6, alpha: 0 });
            stage.solid(put(0, 0, -THICK / 2), [size, size * LONG, size * THICK], CLOSED, box.ready(1));
        } else if (gap + deep * size > long * 0.008) {
            const tall = Math.max(THICK * 0.8, deep);
            const inner = [width - wall * 2, length - wall * 2] as const;
            stage.flat(put(0, 0, -tall - 0.05), size * inner[0] * 1.02, size * inner[1] * 1.02, {
                kind: 6,
                alpha: clamp(slide * 3)
            });
            this.tray(box, put, size, tall);
        }
        if (slide > 0 && slide < 1) this.sleeve(box, put, size, slide, front);
        this.burst(box, put, size, way.burst, front);
        stage.light = lamp;
        return pose;
    }

    /** The four boards of the drawer. */
    private tray(
        box: Box,
        put: (x: number, y: number, z: number, t?: Turn) => Matrix,
        size: number,
        tall: number
    ) {
        const { width, length, wall } = TRAY;
        const look: Look = { ...box.ready(1), peek: undefined };
        const board = (x: number, y: number, w: number, l: number, ends: number) =>
            this.stage.solid(
                put(x, y, -tall / 2 - CARD - 0.002),
                [w * size, l * size, tall * size],
                [Skin.card, Skin.card, Skin.card, Skin.card, ends, ends],
                look
            );
        board((width - wall) / 2, 0, wall, length, Skin.card);
        board((wall - width) / 2, 0, wall, length, Skin.card);
        board(0, (length - wall) / 2, width, wall, Skin.card);
        board(0, (wall - length) / 2, width, wall, Skin.card);
    }

    /** The sleeve with the label and its hole. First it slides along the drawer, then it flies past the eye. */
    private sleeve(
        box: Box,
        put: (x: number, y: number, z: number, t?: Turn) => Matrix,
        size: number,
        slide: number,
        front: Matrix
    ) {
        const up = slide ** 1.7;
        const free = Math.max(0, slide - 0.22) / 0.78;
        const near = (-front[14]! / size) * 0.8;
        const side = box.index % 2 ? 1 : -1;
        const own = put(
            side * free * free * 0.5,
            up * 2.3,
            free ** 1.8 * near,
            turn(turnZ(-side * free * free * 0.42), turnX(free * 0.75))
        );
        const look = box.ready(1);
        const board = (x: number, z: number, w: number, h: number, skins: number[]) =>
            this.stage.solid(
                times(own, place([x * size, 0, z * size], STILL, 1)),
                [w * size, LONG * size, h * size],
                skins,
                look
            );
        const { card, strike } = Skin;
        const plain = { ...look, peek: undefined };
        const strip = (x: number, skins: number[]) =>
            this.stage.solid(
                times(own, place([x * size, 0, (-THICK / 2 - CARD / 2) * size], STILL, 1)),
                [CARD * size, LONG * size, (THICK - CARD) * size],
                skins,
                plain
            );
        strip(0.5 - CARD / 2, [card, card, strike, card, card, card]);
        strip(CARD / 2 - 0.5, [card, card, card, strike, card, card]);
        board(0, -CARD / 2, 1, CARD, [Skin.front, card, card, card, card, card]);
    }

    /** What jumps out when the drawer opens. On the way back it falls in again. */
    private burst(
        box: Box,
        put: (x: number, y: number, z: number, t?: Turn) => Matrix,
        size: number,
        k: number,
        front: Matrix
    ) {
        const { flying } = box;
        if (!flying || k <= 0 || k >= 1) return;
        const { stage } = this;
        const eye = -front[14]! / size;
        const random = chance(box.index + 40);
        const look: Look = {
            ...box.ready(1),
            peek: undefined,
            tint: rgb(flying.bone),
            tint2: rgb(flying.pips)
        };
        const count = 20 + flying.dice;
        for (let i = 0; i < count; i++) {
            const solid = i < flying.dice;
            const [late, wide, far, big, spin] = [random(), random(), random(), random(), random()];
            const p = clamp((k - late * 0.22) / 0.74);
            if (p <= 0 || p >= 1) continue;
            const a = i * 2.4 + late;
            const out = 0.08 + p ** 0.8 * (0.35 + wide * 0.75);
            // Thrown at the eye. Most of them fly by.
            const z = -0.7 + p ** 1.25 * (1.6 + far * 4.2);
            if (eye - z < 0.35) continue;
            const x = Math.cos(a) * out;
            const y = Math.sin(a) * out * 1.35 + 0.5 * p - 0.95 * p * p;
            const s = (solid ? 0.15 + big * 0.07 : 0.2 + big * 0.2) * size * clamp(p * 7);
            const way = a + p * (spin - 0.5) * 11;
            const at = put(
                x,
                y,
                z,
                solid || i % 3 === 0
                    ? turn(turnZ(way), turnX(p * 7 * (spin - 0.3) + i), turnY(p * 5 * wide + i))
                    : turnZ(way)
            );
            if (solid) stage.solid(at, [s, s, s], DICE, look);
            else
                stage.flat(at, s, s, {
                    texture: flying.sheets[i % flying.sheets.length],
                    more: [0.006, 1.4, 1.4, 0.022],
                    beat: i,
                    behind: true
                });
        }
    }

    private drawSeal(at: Matrix, size: number, shade: number) {
        if (at[10]! < 0.05) return;
        this.stage.flat(
            times(at, place([0, 0, (THICK / 2 + 0.004) * size], STILL, 1)),
            size,
            size * LONG,
            { texture: this.seal, tint: [shade, shade, shade] }
        );
    }
}
