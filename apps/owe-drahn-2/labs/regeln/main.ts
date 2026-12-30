import { pickTake, runLab } from "../../src/labs/lab.ts";
import { RoomCore, type Rules } from "../../src/net/room.ts";
import { houseBot } from "./bots.ts";
import { houseHud } from "./hud.tsx";
import { houseStep, type HAction } from "./rules.ts";
import { houseShow } from "./show.ts";
import { TAKES } from "./takes.ts";

// ?lives=4 plays any take shorter.
const lives = Number(new URLSearchParams(location.search).get("lives")) || undefined,
    take = { ...pickTake({ ...TAKES, a: TAKES.a! }) };
take.house = { ...take.house, lives };

// The room waits for the show; tell it how long the new moments take.
Object.assign(RoomCore.BEAT, {
    thrown: 1000,
    cranked: 750,
    pushed: 450,
    swapped: 1150,
    stole: 950,
    haunted: 800,
    returned: 1100,
    fifteen: 1100
});

// The house rules know more moves and events than the core types do.
const rules: Rules = {
    step: (s, a, rng) => houseStep(take.house, s, a, rng) as ReturnType<Rules["step"]>,
    bot: (s, id, rng) => houseBot(take.house, s, id, rng) as ReturnType<Rules["bot"]>
};

// Throwing, cranking and passing have no client message yet, so the buttons talk to the local room directly.
// Online these would be three new messages: { t: "throw", target }, { t: "crank" } and { t: "pass" }.
const act = (a: HAction) =>
    (lab.room.room as unknown as { act(a: HAction, asker: string): void }).act(a, "me");
const lab: ReturnType<typeof runLab> = runLab({
    rules,
    hud: houseHud(take, act),
    extra: [houseShow(() => lab.d)]
});
