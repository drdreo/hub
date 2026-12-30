import { renderToStaticMarkup } from "react-dom/server";
import { Face } from "../drumherum/faces.tsx";

/** The same face as in the lobby, as a standalone picture. */
export const faceSvg = (look: number, dead: boolean) =>
    renderToStaticMarkup(
        <Face
            look={look}
            dead={dead}
            bare
        />
    ).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"');
