import { Vector3 } from "three";
import { ease } from "../../src/stage/clock.ts";
import { C } from "./actor.ts";
import type { Take } from "./cast.ts";
import { kasperl, SILL, type Kasperl } from "./kasperl.ts";
import { woodMaterial } from "./kit.ts";

export const kasperltheater = (): Take<Kasperl> => {
    const mat = woodMaterial({ bare: "#d8ab6a", worn: 0.55 });
    const a = new Vector3(),
        b = new Vector3();
    return {
        name: "kasperltheater",
        make: look => kasperl(look, mat),
        headY: 2.0,
        maxTurn: 1.2,
        chin: 0.16,
        signOut: 1.95,
        mine: { r: 5.75, y: 0, signX: 0, signY: 1.35 },
        radius: 5.75,
        size: 0.9,
        font: '"Chango", "Cooper Black", Georgia, serif',
        weight: 400,
        sign: { board: "#7d1420", edge: "#e2b23a", ink: "#ffe9b0", dim: "#c4836a", pip: "#ffd05a" },
        dead(m, on) {
            m.b.limp = on ? 1 : 0;
            m.b.bare = on ? 1 : 0;
            if (on) m.b.lives(0);
        },
        /** Slaps out one of its own lights. What was in it lands on the count. */
        async owed(cast, m, lives) {
            const { ctx } = cast,
                { clock } = ctx,
                { b: body, a: actor } = m,
                bulb = body.lit[lives]!;
            body.lives(lives + 1);
            const home = body.homes[lives]!;
            actor.grab.set(home.x || 0.01, home.y + 0.75, SILL.z - 0.05);
            a.set(home.x, 0.4, SILL.z + 0.6);
            actor.group.localToWorld(a);
            actor.feel("tug", a, clock.t, 0, 0.62);
            void clock.tween(180, k => (actor.grip = k), ease.out);
            // The bulb knows.
            await clock.tween(
                430,
                k => bulb.scale.setScalar(1 + 0.18 * Math.sin(k * 34) * k),
                ease.linear
            );
            await clock.tween(90, k => (actor.grab.y = home.y + 0.75 - 0.8 * k), ease.in);
            cast.shake(0.26);
            actor.kick(C.lift, 4);
            actor.kick(C.squash, 4);
            body.off(lives);
            a.copy(home);
            b.set(0, 0.45, 0);
            actor.group.worldToLocal(b);
            actor.feel("shock", b, clock.t, 0.05, 0.7);
            void clock.tween(250, k => (actor.grip = 1 - k), ease.linear, 60);
            await clock.tween(
                620,
                k => {
                    bulb.position.lerpVectors(a, b, k);
                    bulb.position.y += Math.sin(k * Math.PI) * 1.6;
                    bulb.scale.setScalar(1 + 0.6 * Math.sin(k * Math.PI));
                },
                ease.linear
            );
            await clock.tween(
                260,
                k => bulb.scale.setScalar(Math.max(0.0001, (1 + k) * (1 - k))),
                ease.out
            );
            body.lives(lives);
            actor.feel(lives <= 2 ? "sad" : "relief", null, clock.t, 0, 1.3);
            await clock.wait(200);
        },
        /** Lights out, the glove slips off, and there stands a hand with nothing on. */
        async died(cast, m, lost) {
            const { ctx } = cast,
                { clock } = ctx,
                { b: body, a: actor } = m;
            actor.feel("shock", ctx.stage.camera.position, clock.t, 0, 1.4);
            for (let i = 5; i >= lost; i--) body.off(i);
            for (let i = lost - 1; i >= 0; i--) {
                body.lit[i]!.scale.setScalar(0.0001);
                body.off(i);
                actor.kick(C.lift, 0.8);
                await clock.wait(420 / lost);
            }
            await clock.wait(170);
            void clock.tween(430, k => (body.limp = k), ease.bounce);
            await clock.wait(260);
            cast.shake(0.25);
            actor.calm();
            // It pops up, looks round, and understands.
            await clock.tween(420, k => (body.bare = k), ease.back);
            actor.feel("shock", ctx.stage.camera.position, clock.t, 0.05, 0.9);
            await clock.wait(720);
            actor.feel("sad", ctx.stage.camera.position, clock.t, 0, 1.6);
            body.lives(0);
        }
    };
};
