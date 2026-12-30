/** Plain controls, a mute switch, a way to play with your eyes shut, and a tray of buttons to audition every moment. */
import { bustChance, canOwe, OWE_MIN } from "../../src/game/engine.ts";
import type { Director } from "../../src/stage/director.ts";
import type { Klang } from "./api.ts";
import { clamp, type Material } from "./desk.ts";
import { HAND } from "./hands.ts";
import { CREW, MATERIALS, MOMENTS, type MomentId } from "./moments.ts";
import { SKIN } from "./scene.ts";
import { ME, type Who } from "./take.ts";

const css = `
.kl{--b:#fff;position:absolute;inset:0;pointer-events:none;color:var(--ink);font:500 15px/1.3 "Bricolage Grotesque",system-ui,sans-serif;font-variant-numeric:tabular-nums}
.kl button,.kl input{font:inherit;pointer-events:auto;touch-action:manipulation}
.kl button{color:inherit;background:none;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.kl button:focus-visible{outline:3px solid var(--hot);outline-offset:2px}
.kl .n{position:absolute;top:max(10px,env(safe-area-inset-top));left:18px;font-weight:800;font-size:96px;line-height:.9;letter-spacing:-.05em;transform-origin:0 0}
.kl .n small{font-size:20px;letter-spacing:0;font-weight:500;opacity:.7;margin-left:6px}
.kl .p{position:absolute;top:max(14px,env(safe-area-inset-top));right:16px;display:grid;gap:4px;justify-items:end}
.kl .p div{display:flex;gap:8px;align-items:center;padding:1px 8px;border-radius:4px}
.kl .p .on{background:var(--ink);color:var(--back);font-weight:800}
.kl .p i{display:inline-block;width:7px;height:12px;margin-left:2px;background:currentColor;border-radius:1px}
.kl .p i.x{opacity:.22}
.kl .p .dead{opacity:.45;text-decoration:line-through}
.kl .low{position:absolute;left:0;right:0;bottom:max(14px,env(safe-area-inset-bottom));display:grid;gap:8px;justify-items:center;padding:0 12px}
.kl .do{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.kl .do button{min-height:56px;padding:6px 22px;border-radius:8px;background:var(--ink);color:var(--back);font-weight:800;font-size:19px;line-height:1.1}
.kl .do button small{display:block;font-size:13px;font-weight:500;opacity:.85}
.kl .do button.owe{background:var(--hot);color:#fff6e6}
.kl .do button:disabled{opacity:.32;cursor:default}
.kl .bar{display:flex;gap:4px;flex-wrap:wrap;justify-content:center}
.kl .bar button{min-height:44px;padding:0 12px;border-radius:8px;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px}
.kl .tip{position:absolute;top:44%;left:50%;transform:translate(-50%,-50%);background:var(--ink);color:var(--back);padding:12px 20px;border-radius:8px;font-weight:800;font-size:20px;white-space:nowrap}
.kl .tray{position:absolute;pointer-events:auto;background:var(--paper);color:var(--on);padding:12px 14px 14px;border-radius:10px;display:grid;gap:10px;overflow:auto;overscroll-behavior:contain;left:14px;top:112px;width:286px;max-height:calc(100% - 128px);box-sizing:border-box}
.kl .tray[hidden]{display:none}
.kl .tray .x{position:sticky;top:-12px;z-index:1;display:flex;justify-content:space-between;align-items:center;margin:-12px -14px -6px;padding:0 0 0 14px;background:var(--paper)}
.kl .tray .x button{min-height:44px;padding:0 16px;text-decoration:underline;text-underline-offset:4px}
.kl .tray h2{margin:0;font-size:15px;font-weight:800}
.kl .tray .g{display:grid;grid-template-columns:1fr 1fr;gap:5px}
.kl .tray .g.m{grid-template-columns:repeat(5,1fr)}
.kl .tray .g button{min-height:44px;padding:4px 8px;border:1.5px solid color-mix(in srgb,var(--on) 45%,transparent);border-radius:6px;text-align:left;font-size:14px;line-height:1.1}
.kl .tray .g.m button{text-align:center;padding:4px 1px;font-size:13px}
.kl .tray .g button.on{background:var(--on);color:var(--paper)}
.kl .tray label{display:grid;gap:2px;font-size:14px}
.kl .tray input{width:100%;height:32px;accent-color:var(--hot);margin:0}
.kl .tray canvas{width:100%;height:26px;display:block}
.kl.shut{background:#0c0a09;color:#d9cdb8;pointer-events:auto}
.kl.shut .n,.kl.shut .p,.kl.shut .tray,.kl.shut [data-klang="tray"]{display:none}
.kl.shut .low{inset:0;padding:0;display:block}
.kl.shut .do{position:absolute;inset:0 0 64px;display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:2px}
.kl.shut .do button{border-radius:0;background:#1a1614;color:#d9cdb8;font-size:24px}
.kl.shut .do button.owe{background:#2a1510}
.kl.shut .bar{position:absolute;left:0;right:0;bottom:10px}
@media (max-width:700px){.kl .n{font-size:84px}.kl .tray{left:8px;right:8px;width:auto;top:auto;bottom:8px;max-height:62%}.kl .tray .g{grid-template-columns:repeat(3,1fr)}}
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = text;
    return e;
};

export function klangHud(k: Klang) {
    return (d: Director, root: HTMLElement) => {
        const skin = SKIN[k.id] ?? SKIN.a!,
            ui = root.appendChild(el("div", "kl"));
        for (const [key, v] of Object.entries(skin)) ui.style.setProperty(`--${key}`, v);
        ui.style.setProperty("--on", k.id === "a" ? "#f8ecd2" : skin.ink);
        document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
        const num = ui.appendChild(el("div", "n")),
            people = ui.appendChild(el("div", "p")),
            tip = ui.appendChild(el("div", "tip", "Tap anywhere for sound")),
            tray = ui.appendChild(el("div", "tray")),
            low = ui.appendChild(el("div", "low")),
            acts = low.appendChild(el("div", "do")),
            bar = low.appendChild(el("div", "bar"));
        const small = (text: string, fn: () => void, name: string) => {
            const b = bar.appendChild(el("button", "", text));
            b.dataset.klang = name;
            b.onclick = fn;
            return b;
        };
        const mute = small("", () => k.mute(), "mute"),
            hear = small("", () => openTray(!!tray.hidden), "tray"),
            shut = small(
                "",
                () => {
                    ui.classList.toggle("shut");
                    paint();
                },
                "shut"
            );
        const openTray = (on: boolean) => {
            tray.hidden = !on;
            hear.textContent = on ? "Close sounds" : "Sounds";
            const wide = innerWidth > 700,
                cam = d.stage.camera;
            low.style.visibility = on && !wide ? "hidden" : "";
            // Keep the table clear of the tray.
            if (on && wide)
                cam.setViewOffset(
                    innerWidth,
                    innerHeight,
                    -Math.min(150, innerWidth * 0.1),
                    0,
                    innerWidth,
                    innerHeight
                );
            else if (on)
                cam.setViewOffset(
                    innerWidth,
                    innerHeight,
                    0,
                    innerHeight * 0.12,
                    innerWidth,
                    innerHeight
                );
            else cam.clearViewOffset();
        };

        // ---- playing -------------------------------------------------------------------------------------------------
        let drawn = "";
        const act = (
            name: string,
            label: string,
            sub: string,
            on: boolean,
            fn: () => void,
            cls = ""
        ) => {
            const b = acts.appendChild(el("button", cls, label));
            if (sub) b.append(el("small", "", sub));
            b.dataset.act = name;
            b.disabled = !on;
            b.onclick = fn;
        };
        const paint = () => {
            const v = d.view.value,
                me = d.me.value ?? "",
                I = v.players.find(p => p.id === me),
                mine = v.turn === me && !v.busy,
                eyes = ui.classList.contains("shut"),
                key = JSON.stringify([
                    v.phase,
                    v.total,
                    v.turn,
                    v.busy,
                    v.choosing,
                    v.players.map(p => [p.id, p.lives, p.ready]),
                    v.winner
                ]);
            mute.textContent = k.muted ? "Sound is off" : "Mute";
            mute.setAttribute("aria-pressed", String(k.muted));
            shut.textContent = eyes ? "Open your eyes" : "Eyes shut";
            tip.hidden = k.awake || k.muted || new URLSearchParams(location.search).has("manual");
            // The first tap wakes the sound. If that rebuilt the button under the finger, the tap itself would be lost.
            if (key === drawn) return;
            drawn = key;
            num.replaceChildren(String(v.total), el("small", "", "of 15"));
            people.replaceChildren(
                ...v.players.map(p => {
                    const r = el(
                            "div",
                            v.turn === p.id ? "on" : p.lives ? "" : "dead",
                            p.id === v.winner ? `${p.name} wins` : p.name
                        ),
                        l = r.appendChild(el("span"));
                    l.setAttribute("aria-label", `${p.lives} lives`);
                    for (let i = 0; i < 6; i++) l.append(el("i", i < p.lives ? "" : "x"));
                    return r;
                })
            );
            acts.replaceChildren();
            if (v.phase === "lobby")
                act("ready", I?.ready ? "Waiting" : "Ready", "", true, () =>
                    d.send({ t: "ready", ready: !I?.ready })
                );
            else if (v.phase === "playing") {
                const bad = Math.round(bustChance(v.total) * 6);
                act("roll", "Roll", mine ? (bad ? `${bad} in 6 kills you` : "Safe") : "", mine, () =>
                    d.send({ t: "roll" })
                );
                if (mine && v.choosing)
                    for (const p of v.players.filter(p => p.lives && p.id !== me))
                        act("choose", p.name, "goes instead", true, () =>
                            d.send({ t: "choose", target: p.id })
                        );
                else
                    act(
                        "owe",
                        "Owe drahn",
                        (I?.lives ?? 0) > 1
                            ? v.total >= OWE_MIN
                                ? "Costs a life"
                                : "From 10"
                            : "Not your last life",
                        mine && canOwe(v, me),
                        () => d.send({ t: "owe" }),
                        "owe"
                    );
            }
        };
        addEventListener("resize", () => openTray(!tray.hidden));
        d.view.subscribe(paint);
        d.me.subscribe(paint);
        k.changed = paint;
        addEventListener("keydown", e => {
            if (e.repeat || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return;
            const press = (a: string) =>
                ui.querySelector<HTMLButtonElement>(`[data-act="${a}"]:not(:disabled)`)?.click();
            if (e.key === "r") press("roll");
            else if (e.key === "o") press("owe");
            else if (e.key === "m") k.mute();
        });

        // ---- auditioning ---------------------------------------------------------------------------------------------
        let hard = 0.7,
            run = 0,
            count = 8;
        const title = (t: string) => tray.appendChild(el("h2", "", t)),
            grid = (cls = "") => tray.appendChild(el("div", `g ${cls}`)),
            slider = (
                label: (v: number) => string,
                max: number,
                value: number,
                fn: (v: number) => void
            ) => {
                const l = tray.appendChild(el("label")),
                    s = l.appendChild(el("span", "", label(value))),
                    i = l.appendChild(el("input"));
                Object.assign(i, {
                    type: "range",
                    min: "0",
                    max: String(max),
                    step: "1",
                    value: String(value)
                });
                i.oninput = () => {
                    s.textContent = label(Number(i.value));
                    fn(Number(i.value));
                };
                return (v: number) => {
                    i.value = String(v);
                    s.textContent = label(v);
                };
            };
        const crew = (): Who[] => {
                const all = k.crew(),
                    me = all.find(w => w.me) ?? ME;
                return [me, ...all.filter(w => !w.me), ...CREW.slice(1)].slice(
                    0,
                    Math.max(4, all.length)
                );
            },
            wait = (sec: number) => new Promise<void>(r => setTimeout(r, sec * 1000)),
            back = async (my: number, sec: number) => {
                await wait(sec);
                if (my === run) k.take.set(d.view.value.total, d.view.value.phase);
            };
        const play = async (id: MomentId, b: HTMLElement) => {
            await k.unlock();
            const my = ++run,
                m = MOMENTS[id],
                asIs = ["roll1", "free", "other", "myturn", "theirturn"].includes(id);
            for (const x of tray.querySelectorAll(".on")) x.classList.remove("on");
            b.classList.add("on");
            k.take.set(asIs ? count : m.n, "playing");
            await wait(0.12);
            buzz(id);
            await m.run(k.take, wait, crew());
            b.classList.remove("on");
            await back(my, 3);
        };
        const buzz = (id: MomentId) => {
            const p = HANDS[id];
            if (p) k.hands.play(id, p(count, k));
        };
        const head = tray.appendChild(el("div", "x"));
        head.append(el("h2", "", "Moments"));
        const close = head.appendChild(el("button", "", "Close"));
        close.onclick = () => openTray(false);
        const g1 = grid();
        for (const [id, m] of Object.entries(MOMENTS)) {
            const b = g1.appendChild(el("button", "", m.label));
            b.dataset.moment = id;
            b.onclick = () => void play(id as MomentId, b);
        }
        title("The count by itself");
        const setCount = slider(
            v => `Hold the count at ${v}`,
            15,
            count,
            v => {
                count = v;
                run++;
                void k.unlock().then(() => k.take.set(v, "playing"));
            }
        );
        const g2 = grid(),
            climb = g2.appendChild(el("button", "", "Climb 0 to 15")),
            stop = g2.appendChild(el("button", "", "Stop"));
        climb.dataset.moment = "climb";
        climb.onclick = async () => {
            await k.unlock();
            const my = ++run,
                c = crew()[0]!;
            k.take.set(0, "playing");
            for (let n = 0; n < 15 && my === run; n++) {
                setCount((count = n + 1));
                k.take.settle(c, {
                    die: 1,
                    before: n,
                    total: n + 1,
                    counted: true,
                    bust: false,
                    power: 0.5
                });
                await wait(k.id === "b" ? 1.25 : 0.62);
            }
            await back(my, 3);
        };
        stop.dataset.moment = "stop";
        stop.onclick = () => {
            run++;
            k.take.set(d.view.value.total, d.view.value.phase);
        };
        title("One hit of the die");
        slider(
            v => `Strength ${v}%`,
            100,
            70,
            v => (hard = v / 100)
        );
        const g3 = grid("m");
        for (const m of MATERIALS) {
            const b = g3.appendChild(el("button", "", m[0]!.toUpperCase() + m.slice(1)));
            b.dataset.hit = m;
            b.onpointerdown = () => void k.unlock().then(() => k.hit(clamp(hard, 0.05), m as Material));
        }
        title("In the hand");
        const strip = tray.appendChild(el("canvas"));
        strip.width = 520;
        strip.height = 52;
        const sg = strip.getContext("2d")!;
        const beat = () => {
            requestAnimationFrame(beat);
            if (tray.hidden) return;
            const { at, pattern } = k.hands.last,
                t = performance.now() - at;
            sg.clearRect(0, 0, 520, 52);
            sg.fillStyle = k.id === "a" ? "#f8ecd2" : skin.ink;
            sg.globalAlpha = 0.25;
            sg.fillRect(0, 25, 520, 2);
            let x = 0;
            pattern.forEach((ms, i) => {
                if (i % 2 === 0) {
                    const on = t > x && t < x + ms;
                    sg.globalAlpha = on ? 1 : 0.6;
                    const h = on ? 50 : 30;
                    sg.fillRect(x / 4, 26 - h / 2, Math.max(3, ms / 4), h);
                }
                x += ms;
            });
        };
        beat();
        openTray(innerWidth > 1000 && !new URLSearchParams(location.search).has("manual"));
        paint();
    };
}
/** Which buzz belongs to which button. */
const HANDS: Partial<Record<MomentId, (n: number, k: Klang) => number[]>> = {
    roll1: (n, k) => HAND.throw(k.take.plan(0.6)).concat(120, HAND.count(1, n + 1)),
    roll6: (_n, k) => HAND.throw(k.take.plan(0.6)).concat(120, HAND.count(6, 6)),
    near: (_n, k) => HAND.throw(k.take.plan(0.6)).concat(120, HAND.count(4, 15)),
    free: (_n, k) => HAND.throw(k.take.plan(0.6)).concat(120, HAND.free()),
    myturn: n => HAND.turn(n),
    chosen: () => HAND.chosen(),
    owe: () => HAND.owe(),
    bust1: (_n, k) => HAND.throw(k.take.plan(0.6)).concat(700, HAND.die(1)),
    bust6: (_n, k) => HAND.throw(k.take.plan(0.6)).concat(700, HAND.die(6)),
    win: () => HAND.win(),
    nudge1: () => HAND.nudge(),
    nudge3: () => HAND.nudge()
};
