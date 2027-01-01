/** The logo of the place, printed on the card. The D is the icon of the page: a hole through one sheet for each game. */
import type { Draw } from "../print/print";
import { TABLE } from "./theme";

const SHADOW = "#0003";

/** Width and height of the logo in its own numbers. */
export const LOGO = [612, 178] as const;

/** The sheets of the D from the top one down. The first two are its shadow and its cut edge. */
// prettier-ignore
const SHEETS: [colour: string, line: number, path: string][] = [
    [SHADOW, 20, "M60 47h70c58 0 90 36 90 88s-32 88-90 88H60Z"],
    ["#f8ecd2", 20, "M56 40h70c58 0 90 36 90 88s-32 88-90 88H56Z"],
    ["#dd3b23", 0, "M56 40h70c58 0 90 36 90 88s-32 88-90 88H56Z"],
    ["#f2745f", 0, "M67.72 54.88h60.55c50.17 0 77.85 31.14 77.85 76.12s-27.68 76.12-77.85 76.12H67.72Z"],
    ["#1f5a3a", 0, "M79.44 69.76h51.1c42.34 0 65.7 26.28 65.7 64.24s-23.36 64.24-65.7 64.24h-51.1Z"],
    ["#2450b8", 0, "M91.16 84.64h41.65c34.51 0 53.55 21.42 53.55 52.36s-19.04 52.36-53.55 52.36H91.16Z"],
    ["#12423f", 0, "M102.88 99.52h32.2c26.68 0 41.4 16.56 41.4 40.48s-14.72 40.48-41.4 40.48h-32.2Z"],
];
// prettier-ignore
const LETTERS = "m71.9-34.7 20 33.1-35.2-.7-19.3-36.6 3.2 33.6L6.6-2l.3-120.2 48.9-3.2L71-120l12.1 13.1L89.9-92l-1.3 15.6-11.9 14.6-15.8 7.3Zm-22-43.1 6.2-7.8-2-10.8-7-3.2-10.6 3 .3 17.3ZM160-103.6l7.7 16.6 5.5 20.2-.3 29.5-7.1 19.1L149 3.3l-46.3 1.2-5.2-120.6 41.9-2.2Zm-12.8 47.1-6.3-20-13.4-1.5-.2 41.6 12.5-1.9ZM255.9-32 272.7-.5l-32 .4L219.3-39l1.8 34.3-34.3 1.5.9-120.1 49.2-1.3 14.8 7.2 11.9 9.3 9.4 16.9-2.7 16.8-10.1 15.6-16.2 4.5Zm-25-46.5 6.4-5.1-2.5-10.1-7.3-4.1-9.7.2-2.2 21.7Zm126 63.6.2 16.3-74.7-.7-2.7-118.5 76.7-1.1V-94l-46.8 5.3-1.3 11.5 3.2 8.4 19.8-.3 1.2 7.9-1.3 14.4-18.5 1.1v22.6l44.2-.1Zm90.3-77-3.3 63.1-6.8 19.3L425.5-4 407.9-.2l-18.3-1.1-12.1-6.5-9.8-14.3 2.2-43.5.2-30.8 9.8-19.1 18.4-4.7 26.7-.5 16 12.4ZM420-72.1l-1-16.2-7.4-8.8-10.7 1.6-5.4 10.5-3 47.9 3 7.4 5.8 3.9 7.9-.3 7.3-6.5Z";

export const drawLogo: Draw = ctx => {
    ctx.translate(146, 152);
    ctx.save();
    ctx.translate(-171, -157);
    ctx.scale(0.74, 0.74);
    ctx.lineJoin = "round";
    for (const [colour, line, path] of SHEETS) {
        const sheet = new Path2D(path);
        ctx.fillStyle = ctx.strokeStyle = colour;
        ctx.lineWidth = line;
        if (colour !== SHADOW) ctx.fill(sheet);
        if (line) ctx.stroke(sheet);
    }
    ctx.fillStyle = "#f7b719";
    ctx.beginPath();
    ctx.arc(136, 140, 15, 0, 7);
    ctx.fill();
    ctx.restore();

    const letters = new Path2D(LETTERS);
    ctx.fillStyle = TABLE.mark;
    ctx.translate(6, 6);
    ctx.fill(letters);
    ctx.fillStyle = "#1c1411";
    ctx.translate(-6, -6);
    ctx.fill(letters);
};
