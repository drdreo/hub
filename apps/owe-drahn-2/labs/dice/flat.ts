import { Quaternion } from "three";
import { UP } from "./look.ts";
import { V } from "./kit.ts";

/** The nearest way to lie flat from here, keeping the top face. */
export const flat = (q: Quaternion, yaw = 0) => {
    const up = UP.clone().applyQuaternion(q.clone().invert());
    const a = [Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)],
        m = a.indexOf(Math.max(...a)),
        n = V()
            .setComponent(m, Math.sign(up.getComponent(m)))
            .applyQuaternion(q);
    return new Quaternion()
        .setFromAxisAngle(UP, yaw)
        .multiply(new Quaternion().setFromUnitVectors(n, UP))
        .multiply(q);
};
