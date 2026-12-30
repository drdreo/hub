import { Plane, Raycaster, Vector2, Vector3 } from "three";
import type { Ctx } from "../../src/stage/act.ts";
import type { Pawns } from "./pawns.ts";
import { near } from "./seats.ts";

export interface AimEvents {
    /** `turn`: the thing itself is dragged round. `point`: it looks where your finger is. */
    style: "turn" | "point";
    active(): boolean;
    targets(): string[];
    grab(): void;
    /** `turn` style: turned by this much. `point` style: look in this direction. */
    move(angle: number): void;
    /** Let go, with the speed it had in rad/s. */
    drop(speed: number): void;
    tap(id: string): void;
}

/** Pointer to intention. Works on the table plane, so it feels the same from any camera. */
export function aim(ctx: Ctx, pawns: Pawns, on: AimEvents) {
    const el = ctx.stage.renderer.domElement,
        cam = ctx.stage.camera,
        ray = new Raycaster(),
        plane = new Plane(new Vector3(0, 1, 0), -0.4),
        hit = new Vector3();
    let drag: {
        id: number;
        x: number;
        y: number;
        angle: number;
        moved: boolean;
        speed: number;
        at: number;
    } | null = null;
    const read = (e: PointerEvent) => {
        const b = el.getBoundingClientRect();
        ray.setFromCamera(
            new Vector2(
                ((e.clientX - b.left) / b.width) * 2 - 1,
                1 - ((e.clientY - b.top) / b.height) * 2
            ),
            cam
        );
        if (!ray.ray.intersectPlane(plane, hit)) hit.copy(ray.ray.direction).multiplyScalar(40);
        return { angle: Math.atan2(hit.z, hit.x), r: Math.hypot(hit.x, hit.z) };
    };
    const under = (e: PointerEvent) => {
        const b = el.getBoundingClientRect();
        let best: string | null = null,
            d = 62;
        for (const id of on.targets()) {
            const p = pawns.head(id).project(cam),
                m = Math.hypot(
                    ((p.x + 1) / 2) * b.width - (e.clientX - b.left),
                    ((1 - p.y) / 2) * b.height - (e.clientY - b.top)
                );
            if (m < d) [best, d] = [id, m];
        }
        return best;
    };
    el.addEventListener("pointerdown", e => {
        if (!on.active()) return;
        const { angle } = read(e);
        drag = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            angle,
            moved: false,
            speed: 0,
            at: e.timeStamp
        };
        el.setPointerCapture(e.pointerId);
        on.grab();
    });
    el.addEventListener("pointermove", e => {
        if (!on.active()) return void (drag = null);
        const { angle, r } = read(e);
        if (!drag) {
            // A mouse can aim without pressing.
            if (on.style === "point" && e.pointerType === "mouse" && r > 1.4) on.move(angle);
            return;
        }
        if (e.pointerId !== drag.id) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return;
        drag.moved = true;
        if (r < 0.9) return void (drag.angle = angle);
        const by = near(angle, drag.angle) - drag.angle,
            dt = Math.max(1, e.timeStamp - drag.at) / 1000;
        drag.speed += (Math.max(-14, Math.min(14, by / dt)) - drag.speed) * 0.4;
        drag.angle = angle;
        drag.at = e.timeStamp;
        on.move(on.style === "turn" ? by : angle);
    });
    const up = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        if (!on.active()) return;
        const id = d.moved ? null : under(e);
        if (id) on.tap(id);
        else on.drop(d.moved ? (e.timeStamp - d.at > 90 ? 0 : d.speed) : 0);
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
}
