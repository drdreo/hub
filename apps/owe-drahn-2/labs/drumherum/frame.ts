import { Vector3 } from "three";
import type { Act } from "../../src/stage/act.ts";

/** Leave room for the controls: the table moves up on phones, left on wide screens, and every seat stays in view. */
export const frame = (): Act => ({
    name: "frame",
    init({ stage, rig }) {
        const fit = () => {
            const tall = stage.el.clientWidth < stage.el.clientHeight;
            const look = tall ? new Vector3(0, 0, 4.9) : new Vector3(4, 0, 0.7),
                pos = new Vector3(0, 9.2, 10.6).multiplyScalar(tall ? 1.32 : 1.3).add(look);
            rig.home = { pos, look, fov: 42 };
            rig.snap(rig.home);
        };
        fit();
        new ResizeObserver(fit).observe(stage.el);
    }
});
