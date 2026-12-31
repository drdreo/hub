/** What a place to play in is made of. house.ts puts one on the stage at a time. */
import type { Color, Group, InstancedMesh, Texture } from "three";
import type { ToneMappingMode } from "postprocessing";
import type { Act, Ctx, View } from "../stage/act.ts";
import type { Wear } from "./traces.ts";

/** Colours of the controls, so that the buttons belong to the same place as the table. */
export interface Colours {
    /** The panel under the table and the name tags. */ page: string;
    /** Buttons and fields on it, lighter than the page. */ pale: string;
    /** Text and lines on page and pale, and the big button while it is your turn. */ ink: string;
    /** "Owe drahn" and everything that kills. White or pale text stands on it. */ hot: string;
    /** The big number over the picture. */ count: string;
    /** The same from 10 up. */ danger: string;
}
/** The part that is always loaded: enough to show the place in the lobby. */
export interface PlaceInfo {
    /** Lower case letters only. It travels through the server. */ id: string;
    name: string;
    /** One dry sentence about it. */ line: string;
    /** A flat printed picture, 100 x 100, in the manner of the players' faces. */ sign: string;
    colours: Colours;
    /** Its code is only fetched by those who play there. */ load(): Promise<{ default: () => Place }>;
}

export interface Look {
    background: Color;
    /** Distances count from the table outwards, wherever the camera stands. null: no fog. */
    fog: { color: Color; near: number; far: number } | null;
    environment: Texture | null;
    environmentIntensity?: number;
    /** The house dims the reflections with the light. True: the place does that itself, every frame. */
    steady?: boolean;
    bloom?: number;
    bloomThreshold?: number;
    vignette?: number;
    tone?: ToneMappingMode;
}
/** The same for every place, so a game feels the same everywhere. All of it moves smoothly. */
export interface Mood {
    /** What the table shows right now, 0..15 and in between. Over 15 while somebody dies. */ count: number;
    /** 0 below nine, 1 at fifteen. */ heat: number;
    /** 0..1.2: how much light is on. Drops when a risky die is about to be shown, goes out on a death. */
    power: number;
    /** 1 = somebody just died and it is dark. */ dark: number;
    /** 1 = the round is over and the light is on the winner. */ focus: number;
    /** Unit vector from the middle to whoever matters now: the one whose turn it is, or the winner. */
    toward: { x: number; z: number };
}
export interface Site extends Ctx {
    /** Phones. Most people play here, so this is the version that counts. */ low: boolean;
    /** Let the page breathe between two heavy steps of building. */ breathe(): Promise<void>;
}
export interface Place {
    /** Everything in it: table, seats, room, lights. The house adds it, removes it and frees its memory. */
    readonly root: Group;
    /** Set in `build`. */ look: Look;
    /** Where the camera looks from, in degrees above the table. Lower shows more of the room. */
    view?: {
        /** 44 to 56. */ phone?: number;
        /** 34 to 44. */ desk?: number;
    };
    /** What the die and the cup are made of. They have to stand out from this table. */
    dice?: {
        die: "oak" | "bone" | "enamel";
        /** Multiplies red leather. */ skin?: string;
        felt?: string;
    };
    /** How the table takes the rings of the cup and the dents of the die. Without it: like plain wood. */
    wear?: Wear;
    /** Room for 30 each. Origin where somebody sits, +Z towards the table. The house puts them round it. */
    seats?: InstancedMesh[];
    build(site: Site): void | Promise<void>;
    /** Runs every frame. */ update(dt: number, t: number, mood: Mood, site: Site): void;
    /** Jump straight to a state, no animation. */ sync?(view: View, site: Site): void;
    /** Special moments, next to what the house already does with light and count. Same timing rules as for acts. */
    on?: Act["on"];
    /** Background sound into `out`, quiet. Returns how to stop it. */
    sound?(ac: AudioContext, out: AudioNode): () => void;
    /** Only for what is not below `root` or in `look`. */ dispose?(): void;
}
