/** Everything flat: what hangs on the wall, the wall itself, and the street in the rain. */
import { fbm, picture, rng, TAU } from "../kit.ts";
import { FACE } from "./top.ts";

/** The big window, in the wall at z = WALL. */
export const WALL = -9.8;
export const WIN = { x0: 1.75, x1: 8.35, y0: 1.2, y1: 7.6 };
/** Mullions and the transom. Light through the window has to know them too. */
export const BARS = { x: [3.95, 6.15], y: 5.6 };
export const TRAM = { long: 15.5, y0: 1.1, y1: 4.85 };

const CHALK = (px: number) => `${px}px 'Bradley Hand', 'Chalkboard SE', 'Segoe Print', cursive`;

/** Three strips: the street, the tram, and the gold letters on the glass. */
export const street = () =>
    picture(1024, 1024, g => {
        const r = rng(3),
            { x0, x1, y0, y1 } = WIN;
        g.save();
        g.scale(1024 / (x1 - x0), 512 / (y1 - y0));
        // The house across the road, wet, and most of it awake.
        const top = y1 - y0;
        g.fillStyle = "#35605c";
        g.fillRect(0, 0, 7, 7);
        for (let i = 0; i < 40; i++) {
            g.globalAlpha = 0.16;
            g.fillStyle = i % 2 ? "#1f3f3d" : "#4d7d75";
            g.fillRect(r() * 7, r() * 4, 0.04 + r() * 0.12, 0.5 + r() * 2);
        }
        g.globalAlpha = 1;
        for (let i = 0; i < 5; i++) {
            const x = 0.22 + i * 1.36,
                y = 2.32,
                lit = [1, 0, 1, 1, 0][i];
            g.fillStyle = "#4a7a72";
            g.fillRect(x - 0.13, y - 0.16, 1.04, 1.62);
            g.fillStyle = "#1a3836";
            g.fillRect(x - 0.18, y + 1.44, 1.14, 0.1);
            g.fillStyle = lit ? (i === 2 ? "#ffd88c" : "#f0a24a") : "#122927";
            g.fillRect(x, y, 0.78, 1.4);
            // Somebody is watching you watching.
            if (i === 3) {
                g.fillStyle = "#1c1210";
                g.beginPath();
                g.arc(x + 0.56, y + 0.78, 0.14, 0, TAU);
                g.ellipse(x + 0.56, y + 1.26, 0.24, 0.34, 0, 0, TAU);
                g.fill();
            }
            g.fillStyle = "#1f3d3a";
            g.fillRect(x + 0.36, y, 0.06, 1.4);
            g.fillRect(x, y + 0.42, 0.78, 0.05);
        }
        g.fillStyle = "#4a7a72";
        g.fillRect(0, 3.94, 7, 0.14);
        // Good neighbours. Open late, too.
        g.fillStyle = "#101c1b";
        g.fillRect(0.1, 4.12, 2.5, 1.5);
        g.fillStyle = "#e8dfc0";
        g.fillRect(0.2, 4.18, 2.3, 0.34);
        g.fillStyle = "#15110e";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.font = "700 0.25px Georgia, serif";
        g.fillText("BESTATTUNG", 1.35, 4.36, 2.1);
        g.fillStyle = "#ffcf7d";
        g.fillRect(0.24, 4.66, 1.5, 0.86);
        g.fillStyle = "#3a2010";
        g.beginPath();
        g.moveTo(0.42, 5.42);
        g.lineTo(0.36, 5.2);
        g.lineTo(0.6, 5.04);
        g.lineTo(1.4, 5.04);
        g.lineTo(1.62, 5.2);
        g.lineTo(1.56, 5.42);
        g.fill();
        g.fillStyle = "#6d4526";
        g.fillRect(1.9, 4.66, 0.56, 0.96);
        // A door further down, and the tobacconist.
        g.fillStyle = "#12211f";
        g.fillRect(4.3, 4.16, 2.3, 1.46);
        g.fillStyle = "#f0a24a";
        g.fillRect(5.5, 4.5, 0.9, 0.9);
        // Pavement and cobbles, all of it shining.
        g.fillStyle = "#20403d";
        g.fillRect(0, 5.6, 7, 1);
        for (let i = 0; i < 90; i++) {
            g.fillStyle = r() < 0.5 ? "#3f6c65" : "#152b29";
            g.fillRect(r() * 7, 5.66 + r() * 0.8, 0.2 + r() * 0.5, 0.03);
        }
        for (const [x, c, w] of [
            [0.8, "#ffcf7d", 1.1],
            [3.1, "#ffd88c", 0.5],
            [4.86, "#ffe7b0", 0.4],
            [5.95, "#f0a24a", 0.6]
        ] as const)
            for (let i = 0; i < 9; i++) {
                g.globalAlpha = 0.85 - i * 0.07;
                g.fillStyle = c;
                const W = w * (0.6 + r() * 0.6);
                g.fillRect(x - W / 2 + (r() - 0.5) * 0.14, 5.62 + i * 0.09, W, 0.045);
            }
        g.globalAlpha = 1;
        // The street lamp.
        g.fillStyle = "#0c1817";
        g.fillRect(4.81, 2.5, 0.1, 3.3);
        g.fillRect(4.58, 2.4, 0.56, 0.12);
        const glow = g.createRadialGradient(4.86, 2.86, 0.05, 4.86, 2.86, 1.1);
        glow.addColorStop(0, "rgba(255,226,160,.8)");
        glow.addColorStop(0.3, "rgba(255,190,100,.25)");
        glow.addColorStop(1, "rgba(255,170,80,0)");
        g.fillStyle = glow;
        g.fillRect(3.7, 1.7, 2.4, 2.4);
        g.fillStyle = "#fff3cf";
        g.beginPath();
        g.moveTo(4.65, 2.52);
        g.lineTo(5.07, 2.52);
        g.lineTo(4.98, 3.16);
        g.lineTo(4.74, 3.16);
        g.fill();
        // Leaded lights above the transom, from when the owner had money.
        const h = top - (BARS.y - y0),
            glass = ["#d99a2b", "#7d9a3a", "#e9c874", "#a63a1f", "#d9b25a"];
        for (let i = 0; i < 12; i++) {
            const w = (x1 - x0) / 12,
                x = i * w;
            g.fillStyle = "#e2c98a";
            g.fillRect(x, 0, w, h);
            g.fillStyle = glass[i % 2 ? 1 : 0]!;
            g.fillRect(x, 0, w, 0.36);
            g.fillStyle = glass[4]!;
            g.beginPath();
            g.moveTo(x + w / 2, 0.5);
            g.lineTo(x + w * 0.92, h * 0.58);
            g.lineTo(x + w / 2, h - 0.2);
            g.lineTo(x + w * 0.08, h * 0.58);
            g.fill();
            g.fillStyle = glass[3]!;
            g.beginPath();
            g.arc(x + w / 2, h * 0.58, 0.12, 0, TAU);
            g.fill();
            g.strokeStyle = "#1a1510";
            g.lineWidth = 0.035;
            g.beginPath();
            g.moveTo(x, 0.36);
            g.lineTo(x + w, 0.36);
            g.moveTo(x + w / 2, 0.36);
            g.lineTo(x + w * 0.92, h * 0.58);
            g.lineTo(x + w / 2, h - 0.2);
            g.lineTo(x + w * 0.08, h * 0.58);
            g.closePath();
            g.moveTo(x + w / 2, h - 0.2);
            g.lineTo(x + w / 2, h);
            g.stroke();
            g.strokeRect(x, 0, w, h);
        }
        g.restore();

        // ---- the tram, 1024 x 256, driving to the left ----
        g.save();
        g.translate(0, 512);
        const box = (x: number, y: number, w: number, h: number, c: string, R = 0) => {
            g.fillStyle = c;
            g.beginPath();
            g.roundRect(x, y, w, h, R);
            g.fill();
        };
        box(10, 20, 1004, 204, "#e9dfc8", 26);
        box(10, 138, 1004, 82, "#b81f14", 14);
        box(10, 130, 1004, 10, "#7c120b");
        box(30, 12, 960, 14, "#5d625c", 6);
        for (const x of [90, 330, 650, 880]) box(x, 214, 100, 34, "#15110e", 12);
        // Warm inside, and full of people who look at nothing.
        for (let i = 0; i < 9; i++) {
            const x = 92 + i * 101,
                door = i === 2 || i === 6;
            box(x, 44, 86, door ? 164 : 82, "#ffdf94", 8);
            if (door) {
                box(x + 40, 44, 6, 164, "#9b2015");
                continue;
            }
            for (let k = 0; k < 2; k++)
                if (r() < 0.62) {
                    const X = x + 22 + k * 38 + r() * 6,
                        c = ["#4b2a18", "#6a3b20", "#2c2a22"][Math.floor(r() * 3)]!;
                    g.fillStyle = c;
                    g.beginPath();
                    g.arc(X, 84 + r() * 8, 12, 0, TAU);
                    g.fill();
                    box(X - 19, 98, 38, 28, c, 9);
                }
        }
        box(22, 46, 52, 84, "#ffe9b0", 10);
        box(34, 74, 24, 56, "#3a2418", 10);
        box(12, 150, 18, 26, "#fffbe8", 8);
        // Every Viennese knows who takes this one.
        box(196, 22, 250, 20, "#15110e", 4);
        g.fillStyle = "#ffc94d";
        g.font = "700 17px Georgia, serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("71  ZENTRALFRIEDHOF", 321, 33);
        box(80, 146, 58, 58, "#f3e8cf", 6);
        g.fillStyle = "#15110e";
        g.font = "900 44px Georgia, serif";
        g.fillText("71", 109, 178);
        g.restore();

        // ---- gold letters, seen from behind ----
        g.save();
        g.translate(1024, 768);
        g.scale(-1, 1);
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.font = FACE()(150);
        g.fillStyle = "#fff";
        g.fillText("Zum scharfen Eck", 512, 100, 980);
        g.font = "700 44px Georgia, serif";
        g.fillText("GUTBÜRGERLICHE KÜCHE  ·  SEIT GESTERN", 512, 206, 960);
        g.restore();
    });

/** Pieces of paper, tin and slate on one sheet. [x, y, w, h] in pixels of 1024. */
export const AT = {
    slate: [0, 0, 400, 560],
    team: [410, 0, 420, 300],
    tin: [410, 310, 300, 200],
    leaf: [840, 0, 184, 250],
    cards: [0, 570, 600, 180],
    mat: [620, 520, 200, 200],
    mat2: [824, 520, 200, 200],
    news: [0, 760, 420, 264],
    bill: [720, 310, 200, 200]
} as const;

export const prints = () =>
    picture(1024, 1024, g => {
        const r = rng(9),
            on = (k: keyof typeof AT, fn: (w: number, h: number) => void) => {
                const [x, y, w, h] = AT[k];
                g.save();
                g.beginPath();
                g.rect(x, y, w, h);
                g.clip();
                g.translate(x, y);
                fn(w, h);
                g.restore();
            };
        g.fillStyle = "#cbb68d";
        g.fillRect(0, 0, 1024, 1024);
        g.textBaseline = "middle";
        on("slate", (w, h) => {
            g.fillStyle = "#1d2320";
            g.fillRect(0, 0, w, h);
            // Wiped with a wet sleeve, for years.
            for (let i = 0; i < 26; i++) {
                g.globalAlpha = 0.035;
                g.strokeStyle = "#e8eee4";
                g.lineWidth = 22 + r() * 30;
                g.beginPath();
                g.moveTo(r() * w, r() * h);
                g.quadraticCurveTo(r() * w, r() * h, r() * w, r() * h);
                g.stroke();
            }
            g.globalAlpha = 0.95;
            g.fillStyle = "#f4f0e2";
            g.textAlign = "center";
            g.font = FACE()(74);
            g.fillText("Heute", w / 2, 50);
            g.fillStyle = "#ffd77a";
            g.fillRect(60, 90, w - 120, 4);
            const line = (y: number, what: string, price: string, c = "#f4f0e2") => {
                g.fillStyle = c;
                g.textAlign = "left";
                g.font = CHALK(41);
                g.fillText(what, 24, y, 275);
                g.textAlign = "right";
                g.fillText(price, w - 20, y, 90);
            };
            line(132, "Gulasch", "8,90");
            line(188, "Beuschel", "9,20");
            line(244, "Krautfleckerl", "7,50");
            line(300, "Schnitzel", "ja");
            g.strokeStyle = "#f4f0e2";
            g.lineWidth = 6;
            g.beginPath();
            g.moveTo(16, 196);
            g.lineTo(w - 24, 178);
            g.moveTo(24, 178);
            g.lineTo(w - 60, 200);
            g.stroke();
            g.fillStyle = "#ff9c7d";
            g.textAlign = "left";
            g.font = CHALK(36);
            g.fillText("Angschriem:", 24, 366);
            g.globalAlpha = 1;
        });
        on("team", (w, h) => {
            g.fillStyle = "#c9ab74";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#a98b58";
            g.fillRect(14, 14, w - 28, h - 62);
            g.fillStyle = "#86703f";
            g.fillRect(14, 170, w - 28, h - 218);
            // Eleven friends, one of them looks the other way.
            for (let i = 0; i < 11; i++) {
                const back = i < 6,
                    x = back ? 50 + i * 64 : 82 + (i - 6) * 64,
                    y = back ? 84 : 138;
                g.fillStyle = "#e9d9b0";
                g.beginPath();
                g.roundRect(x - 21, y + 15, 42, 58, 9);
                g.fill();
                g.fillStyle = "#5e3a1c";
                g.fillRect(x - 6, y + 15, 12, 58);
                g.fillStyle = "#d9b98a";
                g.beginPath();
                g.ellipse(x, y, 13, 16, 0, 0, TAU);
                g.fill();
                g.fillStyle = "#3d2613";
                g.beginPath();
                g.arc(x, y - 6, 14, Math.PI, TAU);
                g.fill();
                if (i % 3 === 0) g.fillRect(x - 9, y + 4, 18, 5);
                g.fillRect(x - 6 + (i === 4 ? 6 : 0), y - 1, 3, 3);
                g.fillRect(x + 4 + (i === 4 ? 6 : 0), y - 1, 3, 3);
            }
            g.fillStyle = "#f1e6c6";
            g.beginPath();
            g.arc(w / 2, 226, 17, 0, TAU);
            g.fill();
            g.fillStyle = "#3d2613";
            g.textAlign = "center";
            g.font = "italic 700 23px Georgia, serif";
            g.fillText("SV Scharfes Eck 1974 · Vorletzter", w / 2, h - 23);
        });
        on("tin", (w, h) => {
            g.fillStyle = "#f1ead6";
            g.fillRect(0, 0, w, h);
            g.strokeStyle = "#a3241a";
            g.lineWidth = 12;
            g.strokeRect(12, 12, w - 24, h - 24);
            g.fillStyle = "#1c1814";
            g.textAlign = "center";
            g.font = FACE()(46);
            g.fillText("Politisieren", w / 2, 62);
            g.fillText("verboten", w / 2, 108);
            g.font = "700 22px Georgia, serif";
            g.fillText("Ausnahme: der Wirt", w / 2, 156);
        });
        on("leaf", (w, h) => {
            g.fillStyle = "#f4ecd8";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#a3241a";
            g.fillRect(0, 0, w, 56);
            g.fillStyle = "#f4ecd8";
            g.textAlign = "center";
            g.font = "700 30px Georgia, serif";
            g.fillText("FREITAG", w / 2, 30);
            g.fillStyle = "#1c1814";
            g.font = "900 130px Georgia, serif";
            g.fillText("13", w / 2, 142);
            g.font = "italic 20px Georgia, serif";
            g.fillText("Hl. Nimmerlein", w / 2, 226);
        });
        on("cards", () => {
            const suit = (x: number, y: number, k: number, s: number) => {
                g.save();
                g.translate(x, y);
                g.scale(s, s);
                g.fillStyle = k < 2 ? "#b3200f" : "#1a1512";
                g.beginPath();
                if (k === 0) {
                    g.moveTo(0, 10);
                    g.bezierCurveTo(-18, -4, -8, -16, 0, -6);
                    g.bezierCurveTo(8, -16, 18, -4, 0, 10);
                } else if (k === 1) {
                    g.moveTo(0, -12);
                    g.lineTo(9, 0);
                    g.lineTo(0, 12);
                    g.lineTo(-9, 0);
                } else {
                    g.moveTo(0, -12);
                    g.bezierCurveTo(18, 2, 8, 12, 1, 5);
                    g.lineTo(4, 12);
                    g.lineTo(-4, 12);
                    g.lineTo(-1, 5);
                    g.bezierCurveTo(-8, 12, -18, 2, 0, -12);
                }
                g.fill();
                g.restore();
            };
            (["A", "10", "K", "B"] as const).forEach((v, i) => {
                g.fillStyle = "#f3ead2";
                g.fillRect(i * 120, 0, 120, 180);
                g.fillStyle = i < 2 ? "#b3200f" : "#1a1512";
                g.textAlign = "center";
                g.font = "900 40px Georgia, serif";
                g.fillText(v, i * 120 + 25, 26);
                suit(i * 120 + 25, 60, i, 1.1);
                if (v === "K" || v === "B") {
                    g.fillStyle = "#c98a1c";
                    g.fillRect(i * 120 + 46, 44, 60, 112);
                    g.fillStyle = "#a3241a";
                    g.fillRect(i * 120 + 52, 92, 48, 58);
                    g.fillStyle = "#f3d9b0";
                    g.beginPath();
                    g.arc(i * 120 + 76, 74, 16, 0, TAU);
                    g.fill();
                } else suit(i * 120 + 70, 110, i, 3);
            });
            g.fillStyle = "#8a2114";
            g.fillRect(480, 0, 120, 180);
            g.strokeStyle = "#f3ead2";
            g.lineWidth = 6;
            g.strokeRect(488, 8, 104, 164);
            g.lineWidth = 2.5;
            for (let i = -4; i < 14; i++) {
                g.beginPath();
                g.moveTo(488 + i * 18, 8);
                g.lineTo(488 + i * 18 + 82, 172);
                g.moveTo(488 + i * 18 + 82, 8);
                g.lineTo(488 + i * 18, 172);
                g.stroke();
            }
        });
        for (const [k, c, t] of [
            ["mat", "#1f4a34", "Bummerl"],
            ["mat2", "#8a2114", "Oans"]
        ] as const)
            on(k, w => {
                g.fillStyle = "#e9dcc0";
                g.fillRect(0, 0, w, w);
                g.fillStyle = c;
                g.beginPath();
                g.arc(w / 2, w / 2, 84, 0, TAU);
                g.fill();
                g.fillStyle = "#f0dca8";
                g.textAlign = "center";
                g.font = FACE()(48);
                g.fillText(t, w / 2, 92, 150);
                g.font = "700 20px Georgia, serif";
                g.fillText("BRÄU · 1 L SCHWER", w / 2, 132, 128);
                g.strokeStyle = "rgba(70,35,10,.4)";
                g.lineWidth = 7;
                g.beginPath();
                g.arc(w * 0.58, w * 0.44, 68, 0.4, 5);
                g.stroke();
            });
        on("news", (w, h) => {
            g.fillStyle = "#ddd2b6";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#1c1814";
            g.textAlign = "center";
            g.font = FACE()(50);
            g.fillText("Der Grantler", w / 2, 34);
            g.fillRect(12, 62, w - 24, 3);
            g.font = "900 30px Georgia, serif";
            g.fillText("Wetter bleibt eine Frechheit", w / 2, 88, w - 30);
            for (let c = 0; c < 4; c++)
                for (let i = 0; i < 12; i++)
                    if (c !== 1 || i > 6)
                        g.fillRect(14 + c * 100, 116 + i * 12, 90 - (i % 5 === 4 ? 34 : 0), 4);
            g.fillStyle = "#8b8069";
            g.fillRect(114, 114, 90, 80);
        });
        on("bill", w => {
            g.fillStyle = "#f4ecd8";
            g.fillRect(0, 0, w, w);
            g.fillStyle = "#23405a";
            g.textAlign = "left";
            g.font = CHALK(26);
            ["4 Krügerl", "4 Krügerl", "1 Soda", "4 Krügerl"].forEach((t, i) =>
                g.fillText(t, 16, 32 + i * 40, 170)
            );
        });
    });

/** Oil paint in Beisl green, waist to ceiling. Fifty years of smoke went up here. */
export const wall = () =>
    picture(1024, 512, g => {
        const r = rng(6),
            w = 1024,
            h = 512,
            // Metres of wall: x -15..15, y 13..1.
            X = (x: number) => ((x + 15) / 30) * w,
            Y = (y: number) => ((13 - y) / 12) * h,
            id = g.createImageData(w, h);
        for (let y = 0, i = 0; y < h; y++) {
            const up = 1 - y / h;
            for (let x = 0; x < w; x++, i += 4) {
                const n = fbm(x / 90, y / 60),
                    f = fbm(x / 13 + 50, y / 24),
                    // Smoke collects above, in clouds.
                    s = Math.min(1, Math.max(0, up * 1.25 - 0.12 + (n - 0.5) * 0.7)),
                    v = 0.9 + (f - 0.5) * 0.22 + (n - 0.5) * 0.2;
                id.data[i] = (92 + (112 - 92) * s) * v;
                id.data[i + 1] = (118 + (84 - 118) * s) * v;
                id.data[i + 2] = (78 + (44 - 78) * s) * v;
                id.data[i + 3] = 255;
            }
        }
        g.putImageData(id, 0, 0);
        // Nicotine runs down in long tears.
        for (let i = 0; i < 60; i++) {
            g.globalAlpha = 0.05 + r() * 0.12;
            g.fillStyle = "#3b2810";
            g.fillRect(r() * w, r() * 200, 1 + r() * 2, 60 + r() * 240);
        }
        g.globalAlpha = 1;
        // Something hung here for a long time.
        g.fillStyle = "rgba(150,176,122,.5)";
        g.fillRect(X(11.6), Y(4.3), X(13) - X(11.6), Y(2.4) - Y(4.3));
        g.fillStyle = "#1a1409";
        g.fillRect(X(12.3), Y(4.5), 3, 5);
        // The painter drew one line in his life that was straight. This is not it.
        g.strokeStyle = "#7a2a18";
        g.lineWidth = 5;
        g.beginPath();
        for (let x = 0; x <= w; x += 16) g.lineTo(x, Y(8.6) + Math.sin(x / 130) * 1.5);
        g.stroke();
        // Cracks round the window.
        g.strokeStyle = "rgba(30,24,10,.7)";
        g.lineWidth = 1.2;
        for (const [x0, y0, a] of [
            [WIN.x1 + 0.3, WIN.y1, -0.7],
            [WIN.x0 - 0.3, WIN.y1, -2.4],
            [-5, 8, -1.2]
        ] as const) {
            let x = X(x0),
                y = Y(y0);
            g.beginPath();
            g.moveTo(x, y);
            for (let i = 0; i < 9; i++) {
                x += Math.cos(a + (r() - 0.5) * 1.6) * 9;
                y += Math.sin(a + (r() - 0.5) * 1.6) * 9;
                g.lineTo(x, y);
            }
            g.stroke();
        }
    });
