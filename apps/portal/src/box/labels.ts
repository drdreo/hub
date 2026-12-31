/**
 * The labels of the boxes, on a sheet of 100 x 150. The heart of every picture is not printed: it is cut out,
 * and what you see there stands inside of the box. `t` is the time in seconds while the label is alive.
 * A new game without a drawing here gets one from its kind, its colour and its number, see `automatic`.
 */
import { minutesText, playersText, type Game } from "../games";
import { fit, measure, wrap, write, type Hand } from "../print/letters";
import { CROWN, cube, fir, hex, mix, numberOf, plane, rgb, type Rgb } from "../print/pieces";
import { poly as contour, type Contour } from "../paper/shape";
import {
    all,
    at,
    disc,
    inside,
    line,
    poly,
    rays,
    rect,
    ring,
    shape,
    star,
    type Draw,
    type Plate,
    type Print
} from "../print/print";

export { rgb, type Rgb };

/** Where the scene stands on the label: its middle, the length of its unit, and the outline of the hole. */
interface Cut {
    x: number;
    y: number;
    r: number;
}
interface Label {
    paper: string;
    inks: [string, string, string];
    /** The card of the box itself: its drawer and the cut edge of the front. */
    tray: string;
    /** Two coloured sheets behind the front, and how much smaller their holes are. */
    plies: [string, string];
    inset: [number, number];
    cut: Cut;
    /** The hole, in units of the scene. Without it the scene brings its own. */
    hole?: Contour[];
    /** The inks of the scene: those of the label, printed over each other, and one or two more. */
    scene: string[];
    hand: Hand;
    /** `edge(w)` draws a line of that width around the hole. */
    front(p: Print, t: number, edge: (width: number) => Draw): void;
}

/** Everything on a label stays inside of the frame of bare paper. */
const FIELD: Draw = ctx => ctx.rect(5, 5, 90, 140);
const TOP: Draw = ctx => ctx.rect(5, 5, 90, 104);

const LABELS: Record<string, Label> = {
    "owe-drahn": {
        paper: "#f8edd4",
        inks: ["#d8321e", "#1d181a", "#f3b41f"],
        tray: "#d8321e",
        plies: ["#f3b41f", "#0f3a2d"],
        inset: [0.05, 0.1],
        cut: { x: 50, y: 75.5, r: 28.5 },
        // The schnapps in the glass, and the die that dips into it.
        hole: [
            contour(
                "-1 -0.98 .04,-0.68 -0.98 .05,0 -0.6 .07,0.68 -0.98 .05,1 -0.98 .04,0.8 0.86 .07,-0.8 0.86 .07"
            )
        ],
        scene: [
            ...["#d8321e", "#1d181a", "#f3b41f", "#f8edd4", "#8e2115", "#17523f", "#0c3027", "#e6cf9c"],
            ...["#b97a1c", "#2d7258"]
        ],
        hand: {
            width: 0.6,
            weight: 0.235,
            round: 0.9,
            gap: 0.07,
            push: i => ({ dy: i % 2 ? 0.035 : -0.035, turn: [0.06, -0.05, 0.04, -0.07, 0.05][i % 5]! })
        },
        front(p, t) {
            // The room turns.
            p.ink(0, rect(5, 5, 90, 140)).cut(
                "all",
                inside(FIELD, rays(50, 47, 130, 13, t * 0.5 + 0.12, 0.42))
            );
            const wave = Math.sin(t * 7) * 1.2;
            p.cut("all", poly(10.5, 37, 89.5, 37, 77, 110, 23, 110));
            p.ink(2, poly(16.6, 45 + wave, 83.4, 45 - wave, 74, 103, 26, 103));
            p.ink(1, all(line(3.8, 13.2, 37, 25.4, 110, 74.6, 110, 86.8, 37), rect(25, 103, 50, 6)));
            const drop = shape("M0-7C4-1 5 1 5 3A5 5 0 0 1-5 3C-5 1-4-1 0-7Z");
            for (const [x, y, r] of [
                [15, 26, 0.95],
                [86, 24, 1.1],
                [25, 13, 0.7],
                [77, 12, 0.6]
            ] as const) {
                const on = (grow: number) => at(x, y + Math.sin(t * 6 + x) * 2, drop, 0, r * grow);
                p.cut("all", on(1.75)).ink(2, on(1.15));
            }
            const jump = Math.abs(Math.sin(t * 5)) * -5;
            cube(p, 50, 31 + jump, 21, -0.12 + Math.sin(t * 5) * 0.2, [5, 3, 6], 1, 2);
            p.solo(1, rect(5, 107, 90, 38));
            p.text("paper", "OWE", 50, 109.8, 12.6, { ...this.hand, gap: 0.12 });
            p.text("paper", "DRAHN", 50, 125, fit("DRAHN", 80, 17.4, this.hand), this.hand);
        }
    },
    "tell-it": {
        paper: "#f5e8cd",
        inks: ["#0f3b3f", "#ee5f27", "#f5bd3e"],
        tray: "#0f3b3f",
        plies: ["#ee5f27", "#0a1c2a"],
        inset: [0.05, 0.095],
        cut: { x: 50, y: 85, r: 43 },
        scene: [
            ...["#0f3b3f", "#ee5f27", "#f5bd3e", "#f5e8cd", "#08211f", "#1c6467", "#9a3a1c", "#d9925c"],
            ...["#0b2c36", "#5b2a1c", "#f48f2d"]
        ],
        hand: {
            width: 0.58,
            weight: 0.2,
            round: 0.28,
            gap: 0.13,
            push: i => ({
                dy: [0.02, -0.03, 0.03, -0.01, 0, 0.03, -0.03][i % 7]!,
                turn: [-0.03, 0.02, 0.03, -0.03][i % 4]!
            })
        },
        front(p, t, edge) {
            const step = Math.floor(t * 9);
            const glow = star(50, 93, 45.5 + Math.sin(step * 1.9) * 1, 0.955, 15, step * 0.05);
            p.ink(0, rect(5, 5, 90, 140)).solo(
                2,
                inside(ctx => ctx.rect(5, 5, 90, 124), glow)
            );
            // The trees stand in the light of the fire.
            const trees = all(
                fir(10, 128, 58, 22),
                fir(21, 129, 40, 18),
                fir(91, 128, 64, 23),
                fir(80, 129, 44, 18),
                rect(5, 125, 90, 20)
            );
            p.ink(0, inside(FIELD, trees));
            p.solo(2, edge(7)).cut("all", edge(3));
            // A line of writing that turns into a plane.
            const drift = Math.sin(t * 2.2) * 1.4;
            p.cut(0, ctx => {
                ctx.beginPath();
                ctx.moveTo(18, 60);
                ctx.bezierCurveTo(12, 48 + drift, 30, 42, 36, 50);
                ctx.bezierCurveTo(41, 58 - drift, 58, 44, 74, 48);
                ctx.lineWidth = 2.4;
                ctx.lineCap = "round";
                ctx.setLineDash([7, 4.4, 2.2, 4.4]);
                ctx.lineDashOffset = -t * 14;
                ctx.stroke();
            });
            p.cut("all", at(83, 43 + drift * 0.8, plane, -0.24 + drift * 0.03, 0.8));
            const log = rect(-19, -2.8, 38, 5.6);
            p.cut("all", all(at(50, 131, log, 0.16), at(50, 131, log, -0.16))).ink(
                1,
                all(at(50, 131, log, 0.16), at(50, 131, log, -0.16))
            );
            p.text("paper", "TELL IT", 50, 12.6, fit("TELL IT", 80, 24, this.hand), this.hand);
        }
    },
    kcdice: {
        paper: "#efe2c1",
        inks: ["#2c6143", "#231b17", "#dfa436"],
        tray: "#2c6143",
        plies: ["#a8301f", "#1d3b28"],
        inset: [0.045, 0.085],
        cut: { x: 50, y: 65, r: 42 },
        scene: [
            ...["#2c6143", "#231b17", "#dfa436", "#efe2c1", "#a8301f", "#1d3b28", "#9cc4b4", "#6d4224"],
            ...["#cdb27c", "#5f9670", "#7c2316"]
        ],
        hand: { width: 0.62, weight: 0.24, round: 0.42, gap: 0.1, nib: 0.7 },
        front(p, t, edge) {
            const sway = Math.sin(t * 3);
            p.ink(1, rect(5, 5, 90, 140)).cut("all", rect(6.6, 6.6, 86.8, 136.8));
            p.ink(0, rect(8.6, 8.6, 82.8, 132.8));
            // A cloth of lozenges behind the arms.
            const cloth: Draw = ctx => {
                for (let y = 0; y < 14; y++)
                    for (let x = 0; x < 9; x++)
                        at(
                            x * 11.8 + (y % 2) * 5.9 + 3,
                            y * 11.6,
                            poly(0, -3, 2.6, 0, 0, 3, -2.6, 0)
                        )(ctx);
            };
            p.solo(
                2,
                inside(ctx => ctx.rect(8.6, 8.6, 82.8, 132.8), cloth)
            );
            const sword = (side: number, wide: number) =>
                at(
                    50,
                    62,
                    all(
                        poly(
                            ...[-2.7 - wide, -50, 0, -57 - wide, 2.7 + wide, -50],
                            ...[2.7 + wide, 32, -2.7 - wide, 32]
                        ),
                        rect(-11 - wide, 32 - wide, 22 + wide * 2, 4.4 + wide * 2),
                        rect(-1.9 - wide, 36, 3.8 + wide * 2, 12),
                        disc(0, 50, 4 + wide)
                    ),
                    side * (0.66 + sway * 0.02)
                );
            for (const side of [-1, 1]) p.cut("all", sword(side, 1.5)).ink(1, sword(side, 0));
            p.solo(1, edge(10)).cut("all", edge(6));
            const crown = poly(...CROWN);
            p.cut("all", at(50, 20.5, crown, 0, 1.16, 1.1)).ink(1, at(50, 20.5, crown, 0, 1.06, 0.96));
            p.solo(2, at(50, 20.5, crown, 0, 0.82, 0.66));
            p.ink(1, all(disc(50, 23.4, 1.8), disc(40, 23.4, 1.4), disc(60, 23.4, 1.4)));
            // The banner.
            p.solo(
                1,
                all(
                    poly(8.6, 115, 22, 115, 22, 137, 8.6, 137, 14, 126),
                    poly(91.4, 115, 78, 115, 78, 137, 91.4, 137, 86, 126)
                )
            );
            const banner: Draw = ctx => {
                ctx.beginPath();
                ctx.moveTo(11, 112);
                ctx.quadraticCurveTo(50, 104 + sway, 89, 112);
                ctx.lineTo(89, 133);
                ctx.quadraticCurveTo(50, 125 + sway, 11, 133);
                ctx.closePath();
                ctx.lineWidth = 1.7;
            };
            p.cut("all", ctx => {
                banner(ctx);
                ctx.fill();
                ctx.stroke();
            }).ink(1, ctx => {
                banner(ctx);
                ctx.stroke();
            });
            const hand: Hand = {
                ...this.hand,
                push: i => ({ dy: Math.abs(i - 2.5) ** 2 * 0.032 - 0.08, turn: (i - 2.5) * 0.045 })
            };
            p.text(1, "KCDICE", 50, 112.6, fit("KCDICE", 70, 14.5, hand), hand);
        }
    },
    electro: {
        paper: "#f4ecda",
        inks: ["#1b4fc4", "#f0492b", "#ffcf2b"],
        tray: "#1b4fc4",
        plies: ["#ffcf2b", "#12352f"],
        inset: [0.034, 0.062],
        cut: { x: 50, y: 58, r: 43.5 },
        scene: [
            ...["#1b4fc4", "#f0492b", "#ffcf2b", "#f4ecda", "#12275f", "#e2d3ac", "#1a6b5c", "#b0301b"],
            ...["#d98a2b", "#8fa3c4"]
        ],
        hand: { width: 0.6, weight: 0.2, round: 0.3, gap: 0.12 },
        front(p, t, edge) {
            const step = Math.floor(t * 10);
            p.ink(0, rect(5, 5, 90, 140));
            // Tracks of a board run out from behind the coil.
            const tracks: Draw = ctx => {
                for (const side of [-1, 1])
                    for (let i = 0; i < 6; i++) {
                        const x = 50 + side * (12 + i * 5.6);
                        const [y, low] = [10 + i * 5.2, 107 - i * 5.2];
                        const out = 50 + side * 50;
                        line(1.7, x, 58, x, y + 9, x + side * 4, y + 5, out, y + 5)(ctx);
                        line(1.7, x, 58, x, low - 9, x + side * 4, low - 5, out, low - 5)(ctx);
                    }
            };
            p.cut(
                "all",
                inside(ctx => ctx.rect(5, 5, 90, 106), tracks)
            );
            for (let i = 0; i < 4; i++) {
                const r = 40 - i * 7.4;
                const lit = t > 0 && (i + step) % 4 === 0;
                p.solo(lit ? 2 : i % 2 ? 0 : 1, disc(50, 58, r)).cut("all", ring(50, 58, r, 1.6));
            }
            p.solo(0, inside(FIELD, at(3.4, 3.4, edge(11)))).solo(2, inside(FIELD, edge(9)));
            p.text("paper", "ELECTRO", 50, 115, fit("ELECTRO", 82, 17, this.hand), this.hand);
            const small: Hand = { ...this.hand, width: 0.62, weight: 0.19, gap: 0.2 };
            const size = fit("ULTRAWAYS", 82, 7.8, small);
            p.solo(2, ctx => write(ctx, "ULTRAWAYS", 50, 134, size, small));
        }
    },
    "owe-drahn-2": {
        paper: "#f6ecd6",
        inks: ["#12694e", "#f1705b", "#16211d"],
        tray: "#f1705b",
        plies: ["#f1705b", "#12694e"],
        inset: [0.035, 0.07],
        cut: { x: 50, y: 52, r: 38.5 },
        scene: [
            ...["#12694e", "#f1705b", "#16211d", "#f6ecd6", "#0c3a2c", "#f3b41f", "#f7c9a6", "#e79a78"]
        ],
        hand: { width: 0.6, weight: 0.235, round: 0.9, gap: 0.08 },
        front(p, _, edge) {
            p.ink(1, rect(5, 5, 90, 140));
            // Lamps around the big wheel.
            p.cut("all", inside(FIELD, disc(50, 52, 45.6))).ink(2, edge(3.4));
            const lamps = Array.from({ length: 28 }, (_, i) => {
                const a = (i / 28) * Math.PI * 2;
                return disc(50 + Math.cos(a) * 42.8, 52 + Math.sin(a) * 42.8, 1);
            });
            p.ink(2, inside(FIELD, all(...lamps)));
            // Roofs of the city, and St. Stephen's.
            const roofs = [
                5, 145, 5, 99, 14, 99, 14, 94, 22, 94, 22, 101, 33, 101, 38, 96, 43, 101, 60, 101, 60,
                93, 78, 93, 81, 91, 83.4, 77, 85.8, 89, 95, 89, 95, 145
            ];
            p.solo(0, poly(...roofs));
            p.text("paper", "OWE", 27.5, 107.5, 13.6, { ...this.hand, gap: 0.1 });
            p.text("paper", "DRAHN", 38, 124.6, fit("DRAHN", 57, 16.6, this.hand), this.hand);
            p.solo(1, ctx => write(ctx, "2", 81, 106.5, 34, { ...this.hand, width: 0.56 }));
        }
    }
};

const LIVELY = ["#f0492b", "#f3b41f", "#f1705b", "#3fae8c", "#ffcf2b", "#ee7f27", "#e9a5a0"];
const HANDS: Hand[] = [
    { width: 0.6, weight: 0.23, round: 0.9, gap: 0.09 },
    { width: 0.6, weight: 0.2, round: 0.25, gap: 0.12 },
    { width: 0.5, weight: 0.2, round: 1, gap: 0.09 },
    { width: 0.7, weight: 0.21, round: 0, gap: 0.11 }
];
/** What is printed around the hole. Quiet, because the hole is the picture. */
const GROUND: ((p: Print, t: number) => void)[] = [
    (p, t) => p.ink(0, rect(5, 5, 90, 104)).solo(1, inside(TOP, rays(50, 57, 130, 11, t * 0.35, 0.42))),
    p => p.ink(0, rect(5, 5, 90, 104)).solo(1, disc(50, 57, 44)),
    p => p.ink(1, rect(5, 5, 90, 104)),
    (p, t) => {
        for (let i = 0; i < 4; i++)
            p.solo(i % 2 ? 1 : 0, inside(TOP, disc(50, 57, 92 - i * 21 + Math.sin(t * 3 - i) * 1.5)));
    }
];

function automatic(game: Game): Label {
    const n = numberOf(game);
    const base = rgb(game.landing);
    // The field stays strong, also when a game lands on nearly black.
    const strong = hex(mix(base, [0.9, 0.55, 0.35], Math.max(0, 0.32 - Math.max(...base))));
    const accent = LIVELY[(n * 3) % LIVELY.length]!;
    const dark = hex(mix(base, [0.07, 0.07, 0.08], 0.78));
    const hand = HANDS[n % HANDS.length]!;
    return {
        paper: ["#f5e9cf", "#f2e7d3", "#f6ecdb"][n % 3]!,
        inks: [strong, accent, dark],
        tray: strong,
        plies: [accent, dark],
        inset: [0.05, 0.09],
        cut: { x: 50, y: 57, r: 35 },
        scene: [
            ...[strong, accent, dark, "#f5e9cf"],
            ...[0.3, 0.6, 0.85].map(k => hex(mix(rgb(strong), [0.96, 0.9, 0.78], k))),
            ...[0.35, 0.65].map(k => hex(mix(rgb(strong), [0.07, 0.06, 0.07], k)))
        ],
        hand,
        front(p, t, edge) {
            GROUND[(n * 3 + 1) % GROUND.length]!(p, t);
            p.solo(2, edge(9)).cut("all", edge(5));
            p.cut("all", rect(5, 109, 90, 40)).ink(2, rect(5, 111.4, 90, 33.6));
            const long = game.name.length > 9 && game.name.includes(" ");
            const words = long
                ? wrap(game.name, 1, measure(game.name, 1, hand) * 0.62, hand)
                : [game.name];
            const height = Math.min(
                ...words.map(word => fit(word, 80, 19 / words.length ** 0.6, hand))
            );
            words.forEach((word, i) => {
                const y = 128.2 + (i - words.length / 2) * height * 1.25 + height * 0.125;
                p.text("paper", word, 50, y, height, hand);
            });
        }
    };
}

const known = new Map<string, Label>();
export function labelOf(game: Game) {
    let label = known.get(game.slug);
    if (!label) known.set(game.slug, (label = LABELS[game.slug] ?? automatic(game)));
    return label;
}

export function drawFront(p: Print, game: Game, t: number, outline: Path2D) {
    const label = labelOf(game);
    const { x, y, r } = label.cut;
    label.front(p, t, width => ctx => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(r, r);
        ctx.lineWidth = width / r;
        ctx.stroke(outline);
        ctx.restore();
    });
}

/** The paper seal of the tax office: nobody has opened this box yet. It is glued over the hole, in real colours. */
export function drawSeal(ctx: CanvasRenderingContext2D, game: Game) {
    const { paper, inks } = labelOf(game);
    const lay = (colour: string, draw: Draw) => {
        ctx.fillStyle = colour;
        draw(ctx);
    };
    ctx.beginPath();
    ctx.rect(0, 0, 100, 150);
    ctx.clip();
    ctx.translate(50, 91);
    ctx.rotate(-0.13);
    lay("rgba(20,8,0,.32)", rect(-60, -8.6, 120, 20.4));
    lay(paper, rect(-60, -10, 120, 20));
    lay(inks[2], all(rect(-60, -8.6, 120, 0.9), rect(-60, 7.7, 120, 0.9)));
    lay(inks[1], rect(-60, -6.8, 120, 13.6));
    lay(inks[2], c =>
        write(c, "COMING", 0, -4.5, 9, { width: 0.66, weight: 0.21, round: 1, gap: 0.24 })
    );
}

/** The back: its name and what you need to know, in one ink. */
export function drawBack(p: Print, game: Game) {
    const label = labelOf(game);
    const plain: Hand = { width: 0.54, weight: 0.16, round: 0.8, gap: 0.13 };
    const big: Hand = { width: 0.54, weight: 0.2, round: label.hand.round ?? 1, gap: 0.09 };
    // The colour of the box. What it says is cut out down to the paper.
    const plate = label.inks.indexOf(label.tray) as Plate;
    p.ink(plate, rect(5, 5, 90, 140));
    const name = fit(game.name, 80, 15, label.hand);
    p.text("paper", game.name, 50, 19 - name / 2, name, label.hand);
    // A box that is not open yet has one line more.
    const [first, step] = game.url ? [31, 38] : [29, 34.5];
    p.cut("all", all(...[0, 1, 2].map(i => rect(9, first + i * step, 82, 0.9))));
    const row = (text: string, small: string, i: number) => {
        const y = first + i * step + step * 0.13;
        const height = fit(text, 78, step * 0.46, big);
        p.text("paper", text, 50, y + step * 0.46 - height, height, big);
        p.text("paper", small, 50, y + step * 0.57, 6, { ...plain, gap: 0.26 });
    };
    const players = playersText(game);
    row(players, players === "1" ? "player" : "players", 0);
    row(minutesText(game).replace(/\s*min$/, ""), "minutes", 1);
    const size = game.url ? 6.4 : 5.8;
    const lines = wrap(game.line, size, 80, plain);
    const middle = game.url ? 126 : 115.4;
    lines.forEach((text, i) =>
        p.text("paper", text, 50, middle - 3 + (i - (lines.length - 1) / 2) * size * 1.5, size, plain)
    );
    if (game.url) return;
    // Not open yet: the seal goes around the box.
    const other = plate === 1 ? 2 : 1;
    p.cut("all", rect(5, 130, 90, 15)).ink(other, rect(5, 131.4, 90, 13.6));
    p.text("paper", "COMING", 50, 134, 8.4, { width: 0.66, weight: 0.21, round: 1, gap: 0.24 });
}
