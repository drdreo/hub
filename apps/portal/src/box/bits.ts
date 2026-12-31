/** What jumps out of a box when it opens: small things cut from printed paper, on a sheet from -1 to 1. */
import type { Game } from "../games";
import { CROWN, plane } from "../print/pieces";
import { all, at, disc, oval, PIPS, poly, rect, ring, shape, star, type Draw } from "../print/print";
import { labelOf } from "./labels";

/** Draws in some colours, one over the other. */
type Bit = [string, Draw][];
const BOLT = poly(0.25, -0.95, -0.6, 0.12, -0.08, 0.12, -0.32, 0.95, 0.6, -0.22, 0.08, -0.22);
const drop = shape("M0-.95C.5-.2.62.05.62.36A.62.6 0 0 1-.62.36C-.62.05-.5-.2 0-.95Z");
const spark = star(0, 0, 0.95, 0.34, 4);
const flame = shape(
    "M.05-.98C.2-.5.75-.25.62.35.5.85.15.95 0 .95-.3.95-.7.7-.62.2-.55-.15-.3-.1-.28-.45-.1-.3-.02-.55.05-.98Z"
);
const small = (draw: Draw, grow: number, y = 0) => at(0, y, draw, 0, grow);
const coin = (rim: string, face: string): Bit => [
    [rim, disc(0, 0, 0.8)],
    [face, all(ring(0, 0, 0.58, 0.09), small(star(0, 0, 0.4, 0.45, 5), 1))]
];

const BITS: Record<string, { bits: Bit[]; dice: number }> = {
    "owe-drahn": {
        bits: [
            [["#f3b41f", star(0, 0, 0.95, 0.46, 5)]],
            [
                ["#f8edd4", drop],
                ["#f3b41f", small(drop, 0.72, 0.08)]
            ],
            [["#f3b41f", star(0, 0, 0.95, 0.46, 5)]],
            [["#d8321e", star(0, 0, 0.9, 0.6, 9)]],
            [["#f3b41f", drop]]
        ],
        dice: 6
    },
    "tell-it": {
        bits: [
            [["#f5e8cd", at(0, 0, plane, 0, 0.078)]],
            [
                ["#ee5f27", flame],
                ["#f5bd3e", small(flame, 0.55, 0.36)]
            ],
            [
                ["#f5e8cd", poly(-0.6, -0.8, 0.62, -0.72, 0.56, 0.82, -0.66, 0.74)],
                [
                    "#0f3b3f",
                    all(
                        rect(-0.42, -0.5, 0.8, 0.1),
                        rect(-0.44, -0.2, 0.66, 0.1),
                        rect(-0.45, 0.1, 0.82, 0.1),
                        rect(-0.46, 0.4, 0.4, 0.1)
                    )
                ]
            ],
            [["#f5bd3e", spark]],
            [["#ee5f27", spark]]
        ],
        dice: 0
    },
    kcdice: {
        bits: [
            coin("#dfa436", "#231b17"),
            [
                ["#a8301f", at(0, 0.15, poly(...CROWN), 0, 0.043)],
                ["#dfa436", at(0, 0.18, poly(...CROWN), 0, 0.031, 0.026)]
            ],
            [["#dfa436", poly(0, -0.9, 0.6, 0, 0, 0.9, -0.6, 0)]],
            coin("#efe2c1", "#2c6143")
        ],
        dice: 5
    },
    electro: {
        bits: [
            [["#ffcf2b", BOLT]],
            [
                ["#12275f", all(rect(-0.2, 0.2, 0.1, 0.75), rect(0.1, 0.2, 0.1, 0.6))],
                ["#f0492b", all(oval(0, -0.3, 0.42, 0.5), rect(-0.42, -0.3, 0.84, 0.55))],
                ["#f4ecda", oval(-0.17, -0.4, 0.08, 0.2)]
            ],
            [["#f4ecda", spark]],
            [["#ffcf2b", BOLT]],
            [
                [
                    "#f4ecda",
                    all(...[-0.45, -0.15, 0.15, 0.45].map(v => rect(v - 0.06, -0.9, 0.12, 1.8)))
                ],
                [
                    "#f4ecda",
                    all(...[-0.45, -0.15, 0.15, 0.45].map(v => rect(-0.9, v - 0.06, 1.8, 0.12)))
                ],
                ["#12275f", rect(-0.66, -0.66, 1.32, 1.32)],
                ["#ffcf2b", rect(-0.3, -0.3, 0.6, 0.6)]
            ],
            [["#f0492b", spark]]
        ],
        dice: 0
    }
};

export interface Bits {
    bits: Bit[];
    /** So many real dice fly with them, in these colours. */
    dice: number;
    bone: string;
    pips: string;
}
export function bitsOf(game: Game): Bits {
    const { inks, paper } = labelOf(game);
    const own = BITS[game.slug];
    if (own) return { ...own, bone: paper, pips: game.slug === "kcdice" ? "#231b17" : inks[1] };
    const [strong, accent, dark] = inks;
    return {
        bits: [
            [[accent, star(0, 0, 0.95, 0.46, 5)]],
            [
                [paper, rect(-0.62, -0.62, 1.24, 1.24)],
                [dark, all(...PIPS[3]!.map(([x, y]) => disc(x * 0.32, y * 0.32, 0.14)))]
            ],
            [[strong, poly(0, -0.9, 0.6, 0, 0, 0.9, -0.6, 0)]],
            [[paper, spark]],
            coin(accent, dark)
        ],
        dice: game.kind === "Dice" ? 5 : 0,
        bone: paper,
        pips: dark
    };
}
