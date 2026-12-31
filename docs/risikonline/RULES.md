# RisikOnline rules and design

[Back to the design overview](README.md)

A player can lose their headquarters (HQ) and still win. You can also clear a rival's HQ,
leave it empty and watch someone else take the star. **Clearing and occupying are separate
decisions.** That distinction matters most when one more star would end the game.

This reconstruction draws on the [2019 source at 45a39eb](https://github.com/drdreo/risikonline/tree/45a39eb).
The examples are worked scenarios based on source inspection. The [player guide][description]
estimated 30–90 minutes per game. A new playtest would need to measure that again.

## The original board

Preserve all 82 connections on the [world map][map], including [sea routes](WORLD-MAP.md). Its 42 territories
fall into six regions. Holding an entire region adds its bonus to each recruitment phase.

| Region        | Extra units |
| ------------- | ----------: |
| Asia          |          +7 |
| Europe        |          +5 |
| North America |          +5 |
| Africa        |          +3 |
| Australia     |          +2 |
| South America |          +2 |

## How a match works

The [configuration][config], [turns][turns] and [game states][states] describe the main loop.
The source has a few inconsistencies, covered under [proposed fixes](#proposed-fixes).

1. **Set up.** Shuffle 2–5 ready players into turn order. Each places an HQ and seven units
   on an empty territory, then passes. HQs cannot share a [border][spacing], including a sea route. Other land starts neutral.
   Victory checks begin after setup.
2. **Recruit.** Take one unit per three territories, rounding down, with a minimum of three.
   Add the region bonuses. Spend the full [income][income] across territories you control.
   Without bonuses, six territories give three units and twelve give four.
3. **Expand or attack.** Move across a single border into empty land, or attack a neighboring
   rival. Always leave at least one unit behind. Repeat in any order. If a battle clears a
   territory, you can expand into it separately, including when it holds an HQ.
4. **Maneuver or pass.** Optionally move units once along an unbroken [path][graph] through
   friendly territory, then pass. [Leave at least one unit in the starting territory][maneuver].
   A rival on the only route blocks the move.

### Fighting a battle

The attacker commits one to three dice, leaving a garrison. **The defender chooses** one or
two dice, up to the number of defending units. Roll six-sided dice. Compare the highest pair,
then the next pair if both sides have another die. The defender wins ties. Each losing die
costs its side one unit. Ignore unmatched dice.

For example, an attack of **6, 4, 1** against **5, 4** costs each side one unit. The six
beats the five, the tied fours favor the defender and the one goes unused. If both sides
can keep [fighting][fight], the attacker may continue or break off.

### Winning

Each occupied HQ is worth one star, including your own. When its [last unit falls][loss],
the defender [loses the star immediately][stars]. The HQ stays on the map. Nobody earns
that star until they occupy the territory.

Hold four stars or be the last player standing to win. A game with two or three players
has too few HQs for a four-star victory.
Players eliminated in battle lose their place in the turn order.

## Proposed fixes

These decisions need review before implementation.

- **Final elimination.** Check victory immediately when a player loses their last unit.
  The historical check on occupation could leave the winner waiting for another move.
- **Opening attack.** Apply the three-die cap on every attack. The opening check only
  required enough troops. Keep expansion counts independent of the dice limit.
- **Elimination.** Keep combat eliminations permanent. The source also contains a separate
  three-unit reentry path. Settle its purpose before introducing noncombat losses.

## A turn to agree on before coding

Use four seats. Ada holds three HQs and has four units in Alaska facing Ben's last HQ in Kamchatka. Ben has one unit
there and still controls another territory. The other two players have land and no HQs.

1. Ada attacks with three dice. Ben has one legal defense and must confirm it. Refresh
   Ben's tab before he responds. He should recover that decision, and Ada should see that
   she is waiting for Ben.
2. Ada rolls **6, 4, 1**. Ben rolls **5**. Only the highest pair counts. Ben loses his unit
   and star. The empty HQ stays on the map. Ben stays in the game. Ada still has three stars.
3. Try both endings. If Ada passes, play continues. If she moves three units into the empty
   HQ, one stays behind, Ada holds four stars and the match ends immediately.

In a separate duel, each player holds one HQ and Ben's only unit guards his HQ. Under the
proposed final elimination fix, clearing that unit ends the duel before Ada needs to occupy it.

## Other historical features

[Supply drops][drops] in rounds 2–15 reward an occupier or the next player who expands there.
[Items][items] reveal a future drop, add three recruits, or inflict one damage per player turn
for three turns. Restore and verify these after the base loop, before claiming full gameplay parity. Spectators, battle
history, summaries, chat, cosmetics, accounts, purchases and admin tools can also wait.

## What exists in the bot branches

Of the four branch tips reviewed, [master][bots] at `45a39eb` selects BalancedBot. It recruits
on a random friendly territory, prefers weak adjacent opponents when it has at least four
units at home, otherwise expands where possible, and skips maneuvering. Voting (`02513b7`)
and gameOverStatistics (`f0a94cf`) retain the same bot behavior.

[advancedBot][advanced] at `66bff84` offers six choices including a greedy evaluator and a
depth-four minimax experiment. The [evaluation][node] uses territory, income, borders and
region progress. Its simulator gives five recruits for six territories where the server gives
three. The [search][search] also updates the wrong bound in its maximizing branch. A future
implementation should share the same rules between actual play and simulation.

The four branches and reviewed bot history contained no training loop, checkpoint, Q-table
or recorded training corpus. That leaves open the possibility of an external experiment.

[description]: https://github.com/drdreo/risikonline/blob/45a39eb/client/src/app/shared/components/risiko-rules/risiko-rules.component.html#L6-L16
[config]: https://github.com/drdreo/risikonline/blob/45a39eb/enums/gameConfig.enum.ts
[graph]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/GraphMap.ts#L92-L154
[maneuver]: https://github.com/drdreo/risikonline/blob/45a39eb/server/states/ManeuverState.ts#L66-L81
[loss]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/Game.ts#L649-L661
[stars]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/Player.ts#L70-L91
[spacing]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/GraphMap.ts#L156-L173
[income]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/PlayerStatistic.ts#L20-L43
[fight]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/Battle.ts#L55-L123
[turns]: https://github.com/drdreo/risikonline/blob/45a39eb/server/models/Game.ts#L406-L718
[states]: https://github.com/drdreo/risikonline/tree/45a39eb/server/states
[map]: https://github.com/drdreo/risikonline/blob/45a39eb/data/map.ts
[drops]: https://github.com/drdreo/risikonline/blob/45a39eb/data/gameConfig.json
[items]: https://github.com/drdreo/risikonline/blob/45a39eb/server/item/item-manager.ts
[bots]: https://github.com/drdreo/risikonline/blob/45a39eb/server/bot/bot.service.ts#L230-L246
[advanced]: https://github.com/drdreo/risikonline/blob/66bff84/server/bot/bot.service.ts#L239-L265
[node]: https://github.com/drdreo/risikonline/blob/66bff84/server/bot/minmax/Node.ts
[search]: https://github.com/drdreo/risikonline/blob/66bff84/server/bot/MinMaxBot.ts#L242-L258
