# Labs: throwaway prototypes

Every folder here is one specialist's experiment. The game master (Andreas) plays each one and decides what lives.
Nothing in here is precious: delete a folder and nothing else breaks.

## The game

Everyone shares one count. On your turn you roll a die and it goes up. **A 3 is free** and adds nothing. Go **over 15** and you
are dead at once, however many lives you had. From **10** up you may instead _drah owe_: burn one of your 6 lives, crank the
count back to 0, then either roll or pick who has to go next. Your last life can't be burned. Last one alive wins.

"Owe drahn" is Austrian dialect for "turn it down". That is the creative north star: the count is something **physical that gets
cranked up**, and owe drahn **cranks it back down**. The table **turns** to whoever is next. The game is luck, nerve and
schadenfreude among friends. It should be funny, tense and a bit mean. It is played with chips and pride, never money.

## Taste

- Aim for something a player would screen-record and send to a friend. One bold idea carried through beats five polite ones.
- No default AI look: no purple-blue gradients, no neon-on-black cyberpunk, no glassmorphism, no floating particles for their own
  sake, no Inter, no emoji as art, no generic low-poly.
- Readable first. At any moment a player must know: the count, whose turn it is, how many lives everyone has, what they can do.
- Built from code: procedural geometry, shaders, canvas textures, WebAudio. No downloaded models or images. Fonts only from
  Google Fonts, with a fallback.
- Phones are the main device. Portrait 390x780 must work, touch targets 44px+, and `?low` must drop the expensive parts.
- Respect `prefers-reduced-motion`: no shake, no flashes. Never flash more than three times a second.

## How it plugs in

- `src/stage/act.ts` is the contract. You write **Acts** and pass them to `runLab` from `src/labs/lab.ts`. Read those two, then
  `src/stage/{director,stage,rig,clock}.ts` and `src/acts/base/index.ts`. All timing goes through `ctx.clock`.
- Replace only what your brief is about. Keep the plain base for the rest, so your idea can be judged by itself.
- Everything you write stays in `labs/<your-lab>/`. Don't touch `src/`, other labs or git. If the foundation is missing something
  or has a bug, work around it in your folder and report it.
- Make several **takes**: really different ideas, not colour variants. `takeId()` reads `?v=a|b|c`.
- Any HUD button you make carries `data-act="ready|roll|owe|choose"`, so the robot can play it. If your input is a gesture, keep
  a button as well.
- Beats have a budget, because the server waits for them: `rolled`+`settled` 1.3 s below 10, 2.7 s from 10 up, 3.2 s when it
  kills or the count stands on 15, `died` 1.5 s, `owed` 1.3 s, `chose` 0.6 s, `turn` 0.5 s, `started` 1.8 s. Whoever takes
  longer makes the screens fall behind. The numbers live in `src/net/room.ts` and the server's `handler.go`.

`lab.json` describes your takes to the gallery: `{ "title", "by", "takes": [{ "id", "title", "pitch", "try" }] }`. `pitch` is one
plain sentence on the idea, `try` is one sentence telling the player what to do to see it at its best.

## Seeing and playing it

The dev server already runs on http://localhost:4300. There is no GPU here, so judge motion from frame-exact contact sheets:

```sh
# from apps/owe-drahn-2
node scripts/shot.mjs <lab> --take b --pose "{phase:'playing',turn:'me',total:9}" \
  --do "lab.fire({type:'rolled',id:'me',die:6,before:9,total:15,counted:true,bust:false,seed:1,throw:{angle:.2,power:.7,spin:.4}})" \
  --at 0,200,500,900,1400 [--phone] [--full] [--out name]     # writes shots/<name>.png, then look at it
node scripts/play.mjs <lab> --take b [--phone] [--shots 5]    # plays a full round through your buttons, fails on any error
node scripts/play.mjs <lab> --headed --slow                   # the same in a real window, on a machine that has one
npx tsc -p tsconfig.app.json --noEmit --emitDeclarationOnly false
```

Bot ids in a posed table are `bot-…`: read them from `lab.d.view.value.players` inside `--do`.
