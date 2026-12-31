import { approach, land, leave, onReturn, reducedMotion, retreat, warm } from "../dive";
import { change, matches, minutesText, playersText, type Mood, type Wish } from "../games";
import { memory } from "../memory";
import { games } from "../shown";
import { clamp } from "../print/space";
import { TILT } from "../print/tilt";
import { wear } from "./ink";
import { Stage } from "./stage";
import { TABLE, tableName } from "./theme";
import { type Box, Table } from "./table";
import { Way } from "./way";

const root = document.documentElement;
root.dataset["table"] = tableName;
document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!.content = TABLE.card;
const calm = reducedMotion();
const list = document.querySelector<HTMLUListElement>("#games")!;
list.replaceChildren(
    ...games.map(game => {
        const item = document.createElement("li");
        const link = document.createElement("a");
        if (game.url) link.href = game.url;
        else link.className = "coming";
        link.draggable = false;
        const name = document.createElement("b");
        name.textContent = game.name;
        const facts = `${playersText(game)} ${playersText(game) === "1" ? "player" : "players"}, ${minutesText(game)}`;
        const about = document.createElement("span");
        about.textContent = `. ${game.url ? "" : "Coming. "}${game.line} ${facts}.`;
        link.append(name, about);
        item.append(link);
        return item;
    })
);
const links = [...list.querySelectorAll("a")];

const canvas = document.createElement("canvas");
canvas.className = "table";
canvas.ariaHidden = "true";
/** Below the boxes: the scene that the way leads through. */
const deep = document.createElement("canvas");
deep.className = "deep";
deep.ariaHidden = "true";
const ink = deep.getContext("2d")!;
/** When the graphics broke twice within a minute, the plain list stays instead of a page that reloads for ever. */
const LOST = "portal:lost";
const lostAgo = (key: string) => Date.now() - Number(memory.get(key) ?? 0);
const stage = lostAgo(`${LOST}:twice`) < 60_000 ? undefined : Stage.create(canvas);
if (stage) start(stage);
else root.classList.remove("inside");

function start(stage: Stage) {
    list.before(deep, canvas);
    root.classList.add("drawn");
    const table = new Table(stage, games);
    const { boxes } = table;
    // Not a way into a game yet, but you can pick it up and look at it.
    for (const box of boxes) if (!box.game.url) links[box.index]!.role = "button";
    canvas.addEventListener("webglcontextlost", () => {
        if (lostAgo(LOST) < 60_000) memory.set(`${LOST}:twice`, String(Date.now()));
        memory.set(LOST, String(Date.now()));
        // Without a memory it could not know that it broke before.
        if (memory.get(LOST)) location.reload();
    });

    // ---------------------------------------------------------------- the matchbook

    const book = document.createElement("div");
    book.className = "book";
    const button = (label: string, act: () => void) => {
        const made = document.createElement("button");
        made.type = "button";
        made.ariaLabel = label;
        made.addEventListener("click", act);
        return made;
    };
    const matchButtons = Array.from({ length: 6 }, (_, i) =>
        button(i ? `${i + 1}${i === 5 ? " or more" : ""} players` : "1 player", () =>
            wishFor("players", wish.players === i + 1 ? undefined : i + 1)
        )
    );
    const times: (number | undefined)[] = [undefined, 5, 15, 30];
    const moods: (Mood | undefined)[] = [undefined, "loud", "cosy", "clever", "quick"];
    const after = <T>(all: T[], now: T) => all[(all.indexOf(now) + 1) % all.length];
    const playersButton = button("Any number of players", () => wishFor("players", undefined));
    const timeButton = button("", () => wishFor("minutes", after(times, wish.minutes)));
    const moodButton = button("", () => wishFor("mood", after(moods, wish.mood)));
    const nameField = document.createElement("input");
    nameField.type = "text";
    nameField.ariaLabel = "Name of the game";
    nameField.autocomplete = "off";
    nameField.spellcheck = false;
    nameField.setAttribute("autocapitalize", "characters");
    nameField.enterKeyHint = "go";
    const says = document.createElement("p");
    says.className = "quiet";
    says.role = "status";
    book.append(...matchButtons, playersButton, timeButton, moodButton, nameField);
    const close = button("Back to the games", () => (dive?.way.landed ? leave() : turnBack()));
    close.className = "close";
    close.innerHTML = `<svg viewBox="0 0 26 60" aria-hidden="true"><path fill="#0005" d="M0 4 26 7V57L0 60Z"/><path fill="#f4e8cf" d="M0 1 23 4V54L0 57Z"/><path fill="#1d181a" d="M15 18 6 29 15 40V33.500L11.500 29 15 24.500Z"/></svg>`;
    document.body.append(book, close, says);

    let wish: Wish = {};
    const fits = (box: Box) => matches(box.game, wish);

    function wishFor<K extends keyof Wish>(key: K, value: Wish[K] | undefined) {
        const next = change(games, wish, key, value);
        if (!next) {
            for (const box of boxes) box.jolt.speed += 30;
            nameField.value = wish.text ?? "";
            wake();
            return;
        }
        wish = next;
        hand = undefined;
        showWish();
        arrange();
        const n = boxes.filter(fits).length;
        says.textContent = `${n} ${n === 1 ? "game" : "games"}`;
    }

    function showWish() {
        const { players, minutes, mood, text } = wish;
        table.ignite(players ?? 0);
        table.tell(
            0,
            players
                ? players === 6
                    ? "6 or more"
                    : `${players} player${players > 1 ? "s" : ""}`
                : "how many?",
            !!players
        );
        table.tell(1, minutes ? `${minutes} min` : "any time", !!minutes);
        table.tell(2, mood ?? "any mood", !!mood);
        table.tell(3, text ? text.slice(-7) : "abc", !!text);
        matchButtons.forEach((b, i) => (b.ariaPressed = String(players === i + 1)));
        playersButton.disabled = !players;
        timeButton.ariaLabel = minutes ? `Time: ${minutes} minutes` : "Any time";
        moodButton.ariaLabel = mood ? `Mood: ${mood}` : "Any mood";
        nameField.value = text ?? "";
    }

    // ---------------------------------------------------------------- where things lie

    let hand: Box | undefined;
    /** The box under the finger, the mouse or the keyboard. */
    let near: Box | undefined;
    let byTouch = false;

    const handSize = () => Math.min(table.area.width * 0.7, (table.area.height * 0.86) / 1.5, 360);
    const handPlace = () => {
        const size = handSize();
        const z = size * 0.55;
        const { area } = table;
        const [x, y] = table.toTable(area.left + area.width / 2, area.top + area.height / 2, z);
        return { x, y, z, size };
    };

    /** Pixels for one unit of the scene in a box of that size. */
    const unit = (box: Box, size: number) => box.inside.peek.hole[2] * size * table.stage.dpr;

    /** Gives every box its aim. */
    function aim() {
        table.active = hand;
        table.dim.goal = hand || dive ? 1 : 0;
        for (const box of boxes) {
            if (box === dive?.box) continue;
            table.rest(box);
            if (box === hand) {
                const to = handPlace();
                box.x.goal = to.x;
                box.y.goal = to.y;
                box.z.goal = to.z;
                box.size.goal = to.size;
                box.yaw.goal = 0;
                box.tipX.goal = TILT;
                box.roll.goal = box.roll.at;
            } else if (box === near) {
                const { size } = box.spot;
                // Small boxes come closer, so that you can read them, and stay clear of the finger.
                const grown = Math.max(size * 1.06, Math.min(140, table.area.width * 0.4));
                box.size.goal = grown;
                box.z.goal = box.spot.z + size * 0.5;
                box.yaw.goal = box.spot.yaw * 0.3;
                if (byTouch && grown > size * 1.3) box.y.goal += grown * 0.9;
                const edge = table.stage.width / 2 - grown * 0.56;
                box.x.goal = clamp(box.x.goal, -edge, edge);
                table.label(box, grown);
                box.inside.cut(unit(box, grown));
            }
        }
        if (hand) {
            table.label(hand, handSize());
            hand.inside.cut(unit(hand, handSize()));
        }
        placeLinks();
    }

    function placeLinks() {
        boxes.forEach((box, i) => {
            const held = box === hand ? handPlace() : undefined;
            const { x, y, z, size, yaw, away } = box.spot;
            // The keyboard frame goes up with its box. Under a mouse the link stays, or the box would run away.
            const up = box === near && root.classList.contains("keys");
            const at = held
                ? table.onScreen(held.x, held.y, held.z, held.size)
                : up
                  ? table.onScreen(box.x.goal, box.y.goal, box.z.goal, box.size.goal)
                  : table.onScreen(x, y + (away ? 0 : table.pan.at), z, size);
            const { style } = links[i]!;
            // Never smaller than a finger.
            at.width = Math.max(44, at.width);
            style.width = `${at.width.toFixed(1)}px`;
            style.height = `${at.height.toFixed(1)}px`;
            const turned = held ? 0 : up ? -box.yaw.goal : -yaw;
            style.transform = `translate(${(at.x - at.width / 2).toFixed(1)}px, ${(at.y - at.height / 2).toFixed(1)}px) rotate(${turned.toFixed(3)}rad)`;
            style.zIndex = held ? "99" : away ? String(Math.round(z)) : "";
            links[i]!.tabIndex = away ? -1 : 0;
        });
    }

    function arrange(instant = false) {
        table.layout(fits, instant);
        aim();
        wake();
    }

    const probe = document.createElement("div");
    probe.style.cssText =
        "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)";
    document.body.append(probe);
    function measureWindow() {
        const { innerWidth: width, innerHeight: height } = window;
        const inset = getComputedStyle(probe);
        const shown = visualViewport
            ? Math.min(height, visualViewport.height + visualViewport.offsetTop)
            : height;
        table.resize(width, height, shown, {
            top: parseFloat(inset.paddingTop) || 0,
            bottom: parseFloat(inset.paddingBottom) || 0
        });
        const { book: b } = table;
        matchButtons.forEach((made, i) => {
            const x = b.x + b.width / 2 + (i - 2.5) * b.pitch;
            Object.assign(made.style, {
                left: `${x - b.pitch / 2}px`,
                top: `${b.y - b.match - 14}px`,
                width: `${b.pitch}px`,
                height: `${b.match + 14}px`
            });
        });
        [playersButton, timeButton, moodButton, nameField].forEach((made, i) => {
            const cell = table.cellRects[i]!;
            Object.assign(made.style, {
                left: `${cell.left}px`,
                top: `${b.y}px`,
                width: `${cell.width}px`,
                height: `${b.flap}px`
            });
        });
    }

    // ---------------------------------------------------------------- the dive

    interface Dive {
        box: Box;
        way: Way;
    }
    let dive: Dive | undefined;
    /** Pixels of the lower canvas for one pixel of the window. */
    let sharp = 1;

    function begin(box: Box) {
        box.playUntil = 0;
        for (const spring of box.springs) spring.speed = 0;
        const { width, height, dpr } = table.stage;
        box.inside.refine();
        table.label(box, table.openSize);
        table.fill(box);
        dive = {
            box,
            way: new Way(box.inside, table.startOf(box), table.openAt(box), width, height)
        };
        hand = near = undefined;
        table.active = box;
        table.dim.goal = 1;
        table.bookOut.goal = 1;
        root.classList.add("dive");
        sharp = Math.min(dpr, Math.sqrt(3_400_000 / (width * height)));
        const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)];
        if (deep.width !== w || deep.height !== h) Object.assign(deep, { width: w, height: h });
        return dive;
    }

    /** The next box, chosen while the last one is still on its way back. */
    let next: Box | undefined;

    function enter(box: Box) {
        if (dive) {
            if (dive.way.dir > 0) return;
            next = box;
            dive.way.hurry = 2.2;
            return;
        }
        if (!box.game.url) return refuse(box);
        const mine = begin(box);
        // The first picture of the way goes out before the browser starts to build the game.
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                if (dive !== mine) return;
                mine.way.game = approach(box.game);
                root.style.background = box.game.landing;
            })
        );
        if (calm) void enterCalmly(mine);
        wake();
    }

    function turnBack() {
        if (!dive || dive.way.landed || dive.way.dir < 0) return;
        dive.way.turnBack();
        root.classList.add("leaving", "shown");
        if (calm) void leaveCalmly();
        wake();
    }

    function comeBack(slug: string, instant: boolean) {
        const box = boxes.find(b => b.game.slug === slug);
        root.classList.remove("inside");
        if (!box) return retreat();
        if (dive?.box !== box) {
            table.label(box, box.spot.size * 1.6);
            begin(box);
            table.dim.jump(1);
            table.bookOut.jump(1);
        }
        const { way } = dive!;
        way.atEnd();
        if (way.game) way.game.frame.inert = true;
        root.classList.remove("game");
        root.classList.add("dive", "leaving");
        if (calm) void leaveCalmly();
        else if (instant) render(performance.now());
        wake();
    }

    /** The box lies on the table again. */
    function arrive() {
        const { box } = dive!;
        dive = undefined;
        root.classList.remove("dive", "leaving", "game", "shown");
        retreat();
        table.active = undefined;
        table.dim.goal = 0;
        table.bookOut.goal = 0;
        // It has weight: the others jump, and it jumps itself.
        box.z.at += 0.5;
        box.z.speed = -box.size.at * 11;
        box.dropped = true;
        box.jolt.speed += 60;
        if (!calm) navigator.vibrate?.(9);
        aim();
        links[boxes.indexOf(box)]!.focus({ preventScroll: true });
        if (!root.classList.contains("keys")) near = undefined;
        aim();
        lastTouched = performance.now();
        const then = next;
        next = undefined;
        if (then) enter(then);
    }

    function stepDive(dt: number) {
        if (!dive || dive.way.landed || calm) return;
        const { box, way } = dive;
        box.inside.t += dt;
        const now = way.step(dt);
        if (way.slammed === 0) {
            box.jolt.speed += 90;
            navigator.vibrate?.(12);
        }
        if (way.game) way.game.frame.style.transform = `scale(${way.size.toFixed(4)})`;
        if (way.dir < 0 && way.c < way.rimless) {
            // The table is in sight again, and so are the other boxes.
            table.dim.goal = table.bookOut.goal = 0;
            root.classList.add("shown");
        }
        if (now === "home") arrive();
        else if (now === "there") touchDown();
    }

    function touchDown() {
        const { box, way } = dive!;
        way.landed = true;
        way.game!.frame.style.transform = "";
        root.classList.add("game");
        root.classList.remove("dive");
        memory.set("portal:colour", box.game.landing);
        land(box.game);
    }

    // Without motion: the scene of the box lies under the table and shows when the table fades, then the game the same way.
    const fade = (layer: HTMLElement, from: number, to: number, ms: number) =>
        layer
            .animate({ opacity: [from, to] }, { duration: ms, easing: "ease-in-out", fill: "forwards" })
            .finished.catch(() => undefined);
    const clear = () => {
        for (const layer of [canvas, deep]) for (const a of layer.getAnimations()) a.cancel();
    };
    async function enterCalmly(now: Dive) {
        const gone = () => dive !== now || now.way.dir < 0;
        now.way.stand();
        const pose = table.draw(2.2, { box: now.box, way: now.way })!;
        now.way.draw(ink, sharp, pose);
        // The canvas of the table keeps its last picture until the scene has taken its place.
        table.draw(2.2);
        still = true;
        await fade(canvas, 1, 0, 220);
        while (!now.way.game && !gone()) await new Promise(requestAnimationFrame);
        if (gone()) return;
        await Promise.all([now.way.game!.ready, new Promise(done => setTimeout(done, 420))]);
        if (gone()) return;
        await fade(deep, 1, 0, 220);
        if (gone()) return;
        touchDown();
    }
    async function leaveCalmly() {
        const seen = Number(getComputedStyle(canvas).opacity);
        still = true;
        table.dim.jump(0);
        table.bookOut.jump(0);
        table.draw(2.2);
        root.classList.remove("game");
        await fade(canvas, dive?.way.landed ? 0 : Math.min(seen, 0.99), 1, 220);
        if (!dive) return;
        still = false;
        clear();
        arrive();
        wake();
    }
    /** The pictures are made by hand now. */
    let still = false;

    /** This box is sealed. You can look at it from all sides. */
    function refuse(box: Box) {
        if (hand !== box) {
            hand = box;
            near = undefined;
            table.backside(box);
            aim();
            box.yaw.speed += 7;
            box.jolt.speed += 50;
            box.roll.goal = calm ? Math.PI : 0;
            if (!calm)
                setTimeout(() => hand === box && !held && ((box.roll.goal = Math.PI), wake()), 620);
        } else box.roll.goal = Math.round(box.roll.goal / Math.PI) * Math.PI + Math.PI;
        wake();
    }

    // ---------------------------------------------------------------- hands

    /** How far a box turns when the hand moves by its width. */
    const TURN = 3.5;
    interface Held {
        id: number;
        box: Box | undefined;
        x: number;
        y: number;
        roll: number;
        tip: number;
        moved: boolean;
        lastX: number;
        lastY: number;
        lastAt: number;
        vx: number;
        vy: number;
        pan: number;
    }
    let held: Held | undefined;
    let dropClick = false;
    let lastTouched = 0;

    const boxOf = (target: EventTarget | null) => {
        const link = (target as Element | null)?.closest?.("#games a");
        return link ? boxes[links.indexOf(link as HTMLAnchorElement)] : undefined;
    };
    const lift = (box: Box | undefined, touch = false) => {
        if (near === box && byTouch === touch) return;
        near = box;
        byTouch = touch;
        if (box) {
            warm(box.game);
            if (!calm) box.playUntil = performance.now() / 1000 + 60;
        }
        for (const other of boxes)
            if (other !== box)
                other.playUntil = Math.min(other.playUntil, performance.now() / 1000 + 0.4);
        aim();
        wake();
    };

    addEventListener("pointerdown", event => {
        lastTouched = performance.now();
        root.classList.remove("keys");
        dropClick = false;
        if (dive || held || !event.isPrimary || event.button) return;
        if ((event.target as Element).closest?.(".book")) return;
        const box = boxOf(event.target);
        if (hand && box !== hand) {
            putDown();
            if (!box) return;
        }
        held = {
            id: event.pointerId,
            box,
            x: event.clientX,
            y: event.clientY,
            roll: box?.roll.at ?? 0,
            tip: box?.tipX.goal ?? 0,
            moved: false,
            lastX: event.clientX,
            lastY: event.clientY,
            lastAt: event.timeStamp,
            vx: 0,
            vy: 0,
            pan: table.pan.goal
        };
        if (box && box !== hand) lift(box, event.pointerType !== "mouse");
        // It will be large in a moment.
        if (box) setTimeout(() => (table.label(box, table.openSize), table.fill(box), wake()), 30);
        if (box) {
            // It gives way where the finger presses.
            const { left, top, width, height } = links[boxes.indexOf(box)]!.getBoundingClientRect();
            box.tipY.goal = ((event.clientX - left) / width - 0.5) * 0.5;
            box.tipX.goal += ((event.clientY - top) / height - 0.5) * 0.4;
        }
    });

    addEventListener("pointermove", event => {
        if (dive) return;
        if (!held) {
            if (event.pointerType !== "mouse") return;
            const box = boxOf(event.target);
            if (!hand) lift(box);
            const shown = hand ?? box;
            if (!shown) return;
            const { left, top, width, height } = links[boxes.indexOf(shown)]!.getBoundingClientRect();
            const k = hand ? 0.35 : 0.55;
            shown.tipY.goal = clamp((event.clientX - left) / width - 0.5, -0.7, 0.7) * k;
            shown.tipX.goal =
                (hand ? TILT : 0) + clamp((event.clientY - top) / height - 0.5, -0.7, 0.7) * k;
            wake();
            return;
        }
        if (event.pointerId !== held.id) return;
        const dx = event.clientX - held.x;
        const dy = event.clientY - held.y;
        const past = Math.max(1, event.timeStamp - held.lastAt) / 1000;
        const keep = Math.exp(-past / 0.04);
        held.vx = held.vx * keep + ((event.clientX - held.lastX) / past) * (1 - keep);
        held.vy = held.vy * keep + ((event.clientY - held.lastY) / past) * (1 - keep);
        held.lastX = event.clientX;
        held.lastY = event.clientY;
        held.lastAt = event.timeStamp;
        if (!held.moved) {
            if (Math.hypot(dx, dy) < 9) return;
            held.moved = true;
            dropClick = true;
            const { box } = held;
            if (table.panMost > 0 && hand !== box && Math.abs(dy) > Math.abs(dx)) {
                held.box = undefined;
                lift(undefined);
            } else if (box && box !== hand) {
                hand = box;
                near = undefined;
                table.backside(box);
                if (!calm) box.playUntil = performance.now() / 1000 + 120;
                aim();
            }
        }
        const { box } = held;
        if (box) {
            const to = handPlace();
            // The box hangs in the hand: it follows, it leans into the movement and it rolls.
            const { area } = table;
            box.x.goal = to.x + (event.clientX - area.left - area.width / 2) * 0.16;
            box.y.goal = to.y - (event.clientY - area.top - area.height / 2) * 0.16;
            box.roll.goal = held.roll + (dx / to.size) * TURN;
            box.tipX.goal = TILT + clamp(dy / to.size, -0.7, 0.7) * 0.75;
            box.tipY.goal = 0;
            box.yaw.goal = clamp(-held.vx * 0.00022, -0.3, 0.3);
        } else if (table.panMost > 0) {
            table.pan.goal = clamp(held.pan - dy, 0, table.panMost);
            table.pan.at = table.pan.goal;
            aim();
        }
        wake();
    });

    const release = (event: PointerEvent) => {
        if (!held || event.pointerId !== held.id) return;
        const { box, moved, vx, vy, x, y, roll: from } = held;
        held = undefined;
        lastTouched = performance.now();
        if (!moved) {
            if (event.type === "pointercancel" || !box) lift(undefined);
            return;
        }
        if (!box) {
            // The table glides on and comes to rest.
            table.pan.goal = clamp(table.pan.goal - vy * 0.28, 0, table.panMost);
            wake();
            return;
        }
        if (
            event.type === "pointercancel" ||
            (Math.abs(vy) > 700 && Math.abs(vy) > Math.abs(vx) * 1.3)
        ) {
            box.x.speed = vx * 0.6;
            box.y.speed = -vy * 0.6;
            return putDown();
        }
        aim();
        const side = Math.round(from / Math.PI);
        const dx = event.clientX - x;
        const sideways = Math.abs(dx) > Math.abs(event.clientY - y);
        // A short flick turns it by one side. A slow hand leaves it on the side that is nearer.
        const flick = sideways && Math.abs(dx) > 18 && Math.abs(vx) > 160 && vx * dx > 0;
        const near = Math.round(box.roll.goal / Math.PI);
        box.roll.goal =
            (flick ? side + Math.sign(dx) * Math.max(1, Math.abs(near - side)) : near) * Math.PI;
        box.roll.speed = clamp((vx / handSize()) * TURN, -14, 14);
        wake();
    };
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
    document.addEventListener("pointerleave", () => !held && !hand && lift(undefined));

    function putDown() {
        const box = hand;
        hand = undefined;
        near = undefined;
        if (box) {
            box.playUntil = 0;
            box.dropped = true;
        }
        aim();
        wake();
    }

    list.addEventListener("click", event => {
        const box = boxOf(event.target);
        if (!box) return;
        // Only the click that belongs to the swipe: one from the keyboard has no `detail`.
        const swiped = dropClick && event.detail > 0;
        dropClick = false;
        if (swiped) return event.preventDefault();
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        enter(box);
    });
    list.addEventListener("dragstart", event => event.preventDefault());

    list.addEventListener("focusin", event => {
        const box = boxOf(event.target);
        if (box && !held && !dive && root.classList.contains("keys")) {
            if (hand && hand !== box) hand = undefined;
            lift(box);
        }
    });
    list.addEventListener("focusout", () => !held && !hand && !dive && lift(undefined));

    addEventListener(
        "wheel",
        event => {
            if (!table.panMost || dive) return;
            table.pan.goal = clamp(table.pan.goal + event.deltaY, 0, table.panMost);
            wake();
        },
        { passive: true }
    );

    // ---------------------------------------------------------------- keys

    nameField.addEventListener("input", () =>
        wishFor("text", nameField.value.trimStart() || undefined)
    );
    nameField.addEventListener("focus", () => {
        if (wish.text) wishFor("text", undefined);
    });
    /** When the last letter was typed outside of the field. A space right after it belongs to the name. */
    let typedAt = -Infinity;
    addEventListener("keydown", event => {
        root.classList.add("keys");
        if (event.key === "Escape") {
            if (dive?.way.landed) leave();
            else if (dive) turnBack();
            else if (hand) putDown();
            else if (Object.keys(wish).length) {
                wish = {};
                showWish();
                arrange();
            }
            return;
        }
        if (dive || event.metaKey || event.ctrlKey || event.altKey) return;
        const inField = event.target === nameField;
        const box = boxOf(event.target);
        if (inField && event.key === "Enter") {
            const first = boxes.find(box => fits(box) && box.game.url) ?? boxes.find(fits);
            nameField.blur();
            if (first) enter(first);
            return;
        }
        const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
            event.key
        ];
        if (arrow && !inField) {
            event.preventDefault();
            const from = box ?? hand;
            const others = boxes.filter(b => fits(b) && b !== from);
            const far = (b: Box) => {
                if (!from) return b.index;
                const x = b.spot.x - from.spot.x;
                const y = from.spot.y - b.spot.y;
                const along = x * arrow[0]! + y * arrow[1]!;
                return along < b.spot.size * 0.3
                    ? Infinity
                    : along + 2.4 * Math.abs(x * arrow[1]! - y * arrow[0]!);
            };
            const next = others.sort((a, b) => far(a) - far(b))[0];
            if (next && far(next) < Infinity) links[next.index]!.focus({ preventScroll: true });
            return;
        }
        // The matchbook has its own buttons.
        if (event.key === " " && event.target instanceof HTMLButtonElement) return;
        const typing = !!wish.text && performance.now() - typedAt < 900;
        if (box && event.key === "Enter" && !box.game.url) {
            event.preventDefault();
            refuse(box);
            return;
        }
        if (box && event.key === " " && !typing) {
            // Turn it over.
            event.preventDefault();
            if (hand !== box) {
                hand = box;
                near = undefined;
                table.backside(box);
                aim();
                box.roll.goal = Math.PI;
            } else box.roll.goal = Math.round(box.roll.goal / Math.PI) * Math.PI + Math.PI;
            wake();
            return;
        }
        if (inField) return;
        const text = wish.text ?? "";
        if (event.key === "Backspace" && text) wishFor("text", text.slice(0, -1) || undefined);
        else if (/^[\p{L}\p{N}]$/u.test(event.key) || (event.key === " " && text))
            wishFor("text", text + event.key);
        else return;
        typedAt = performance.now();
        event.preventDefault();
        const first = boxes.find(fits);
        if (first && wish.text) links[first.index]!.focus({ preventScroll: true });
    });

    // ---------------------------------------------------------------- the clock

    let last = 0;
    let running = false;
    let beat = -1;
    let nextPlay = 1.6;
    let nextTurn = 4.5;
    /** Some label comes alive, and now and then a box shows its back. */
    function idle(now: number) {
        if (calm || dive || hand || near || held) return;
        const quiet = now - lastTouched / 1000;
        const shown = boxes.filter(box => !box.spot.away);
        const pick = () => shown[Math.floor(Math.random() * shown.length)]!;
        if (now > nextPlay) {
            pick().playUntil = now + 1.8;
            nextPlay = now + 2.4;
        }
        if (now > nextTurn && quiet > 2.5) {
            const box = pick();
            nextTurn = now + 8;
            table.backside(box);
            box.z.speed += 420;
            box.roll.goal = Math.PI;
            setTimeout(() => {
                if (hand === box || dive?.box === box) return;
                box.roll.goal = 0;
                box.z.speed += 420;
            }, 2300);
        }
    }

    /** The scenes that move now. With many boxes only some of them, others take over after a while. */
    let awake: Box[] = [];
    let nextShift = 0;
    const AWAKE = 6;
    let turnOf = 0;
    /**
     * The scenes are moved by hand like a film with cut paper: one sheet of one scene after the other, as many as fit
     * into a picture. So thirty boxes cost not more than five.
     */
    function liven(now: number, dt: number) {
        if (dive) return false;
        if (calm) {
            // Nothing moves, but a box that came closer still gets its sharper sheets.
            const box = boxes.find(box => box.inside.waits);
            box?.inside.refresh();
            if (box) dirty = true;
            return false;
        }
        if (now > nextShift) {
            nextShift = now + 3;
            const shown = boxes.filter(box => !box.spot.away && box.inside.peek.layers);
            awake = shown.length <= AWAKE ? shown : awake.filter(box => shown.includes(box)).slice(-3);
            while (awake.length < Math.min(AWAKE, shown.length)) {
                const more = shown[Math.floor(Math.random() * shown.length)]!;
                if (!awake.includes(more)) awake.push(more);
            }
        }
        const first = hand ?? near;
        const moving = first && !awake.includes(first) ? [...awake, first] : awake;
        if (!moving.length) return false;
        for (const box of moving) box.inside.t += dt;
        const until = performance.now() + 2.4;
        for (let done = 0; done < moving.length * 3; done++) {
            // The box in the hand gets every second sheet.
            const box = first && done % 2 === 0 ? first : moving[turnOf++ % moving.length]!;
            if (Math.cos(box.roll.at) > 0) box.inside.refresh();
            if (performance.now() > until) break;
        }
        return true;
    }

    /** The eye is never quite still, so the scenes shift behind their holes. */
    const aimEye: [number, number] = [0, 0];
    function look(now: number, dt: number) {
        if (calm) return;
        const k = 1 - Math.exp(-dt * 5);
        table.eye[0] += (aimEye[0] + Math.sin(now * 0.7) * 0.1 - table.eye[0]) * k;
        table.eye[1] += (aimEye[1] + Math.cos(now * 0.53) * 0.08 - table.eye[1]) * k;
    }
    addEventListener("pointermove", event => {
        if (event.pointerType !== "mouse") return;
        aimEye[0] = (0.5 - event.clientX / innerWidth) * 0.35;
        aimEye[1] = (0.5 - event.clientY / innerHeight) * 0.3;
    });
    let level: [number, number] | undefined;
    addEventListener("deviceorientation", event => {
        const { gamma, beta } = event;
        if (gamma === null || beta === null) return;
        // The way you hold it now slowly becomes the middle.
        level ??= [gamma, beta];
        level[0] += (gamma - level[0]) * 0.02;
        level[1] += (beta - level[1]) * 0.02;
        aimEye[0] = clamp((gamma - level[0]) / 60, -0.35, 0.35);
        aimEye[1] = clamp((beta - level[1]) / 60, -0.35, 0.35);
    });

    function render(ms: number) {
        const now = calm ? 2.2 : ms / 1000;
        if (still) return;
        const inside = dive && !calm ? dive : undefined;
        const pose = table.draw(now, inside);
        if (inside && pose) inside.way.draw(ink, sharp, pose);
    }

    let odd = false;
    function tick(ms: number) {
        if (dive?.way.landed) {
            running = false;
            return;
        }
        const again = requestAnimationFrame(tick);
        const dt = Math.min(0.1, (ms - last) / 1000);
        last = ms;
        const now = ms / 1000;
        idle(now);
        look(now, dt);
        stepDive(Math.min(dt, 0.05));
        if (dive?.way.landed) return;
        const moved = table.step(calm ? 1 : dt, now);
        const alive = liven(now, dt);
        const beatNow = Math.floor(now * 9);
        const flicker = table.burning && !calm && beatNow !== beat;
        beat = beatNow;
        odd = !odd;
        // While only the scenes move, every second picture is enough.
        if (moved || dive || flicker || dirty || (alive && odd)) {
            dirty = false;
            render(ms);
        } else if (calm && !dive) {
            // Everything lies still until somebody does something.
            running = false;
            cancelAnimationFrame(again);
        }
    }
    let dirty = true;
    function wake() {
        dirty = true;
        if (running) return;
        running = true;
        last = performance.now();
        requestAnimationFrame(tick);
    }

    // ---------------------------------------------------------------- first picture

    measureWindow();
    showWish();
    for (const cell of table.cells) cell.roll = 1;
    table.layout(fits, true);
    let returned = false;
    onReturn((slug, { instant }) => {
        returned ||= instant;
        comeBack(slug, instant);
    });
    aim();
    boxes.forEach((box, i) => {
        if (!returned && !calm) {
            // Thrown on the table, one after the other.
            box.z.at = 620 + (i % 3) * 60;
            box.z.speed = -900;
            box.yaw.at += (i % 2 ? 1 : -1) * 0.5;
            box.tipX.at = 0.5;
            box.dropped = true;
            box.delay = 0.05 + (i * 0.42) / boxes.length;
        }
    });
    // The labels are printed and cut before they are seen, a few in each picture.
    let printed = 0;
    const print = () => {
        const until = performance.now() + 9;
        while (printed < boxes.length && performance.now() < until) {
            const box = boxes[printed++]!;
            table.label(box, box.spot.size);
            box.inside.cut(unit(box, box.spot.size));
        }
        if (printed < boxes.length) requestAnimationFrame(print);
        wake();
    };
    print();
    /** While nothing happens everything for the way in is made ready, so that the first way is as smooth as the next. */
    const jobs = [
        () => void wear(),
        ...boxes.slice(0, 12).flatMap(box => [() => box.inside.refine(), () => table.fill(box)]),
        () => {
            // One hidden rehearsal. The picture of the table is drawn over it before anybody sees it.
            const box = boxes[0]!;
            const { width, height } = table.stage;
            const way = new Way(box.inside, table.startOf(box), table.openAt(box), width, height);
            Object.assign(way, { lift: 1, slide: 0.4, burst: 0.4, way: 0.2 });
            const pose = table.draw(performance.now() / 1000, { box, way })!;
            way.draw(ink, 0.5, pose);
            Object.assign(way, { slide: 0 });
            table.draw(performance.now() / 1000, { box, way });
            render(performance.now());
        }
    ];
    const prepare = () => {
        if (!dive && !held && printed === boxes.length) jobs.shift()?.();
        if (jobs.length) setTimeout(prepare, 90);
    };
    if (!calm) setTimeout(prepare, 1100);
    root.classList.remove("inside");
    wake();

    let resizing = 0;
    const resized = () => {
        cancelAnimationFrame(resizing);
        resizing = requestAnimationFrame(() => {
            measureWindow();
            arrange(true);
            if (dive) {
                dive.way.from = table.startOf(dive.box);
                dive.way.to = table.openAt(dive.box);
                dive.way.measure(innerWidth, innerHeight);
            }
            for (const box of boxes) {
                table.label(box, box.spot.size);
                box.inside.cut(unit(box, box.spot.size));
            }
        });
    };
    addEventListener("resize", resized);
    visualViewport?.addEventListener("resize", resized);
}
