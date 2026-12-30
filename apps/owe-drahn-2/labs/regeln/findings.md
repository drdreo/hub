# House rules: findings

20,000 rounds per row, four players, six lives, played by a solver that makes no mistakes. Minutes are my guess: 1.6 s per
roll, 0.8 to 2.2 s of thinking. Repeat with `node labs/regeln/sim/run.ts core` (or `choice`, `skill`, `a`, `b`, `c`,
`dominance`, `killed`).

## The core holds up

-   **When to burn a life:** from 11 with four or more lives, from 12 with two or three.
-   **Skill counts.** An even share is 25%. Against perfect players, always burning at 11 wins 21%, at 13 12%, never 3%.
-   **Going first doesn't matter:** all seats win 25%, give or take 0.3.
-   **Leaders are beatable.** Whoever leads alone at the first death wins 41%.
-   **16% of rounds have no drama:** no survived coin-flip roll, no big stack lost, no last pair on one life.

Three soft spots:

1.  **It's long:** 81 rolls, about 6 minutes.
2.  **Handing over is toothless.** The victim starts at 0, so it's a gift. It beats rolling yourself by about 2 points, but
    whom you pick changes your chances by only half a point.
3.  **The first to die sits out half the round.**

## The three rules

|                            | Core | a: throw | b: ghosts | c: swap |
| -------------------------- | ---- | -------- | --------- | ------- |
| Rolls                      | 81   | **25**   | 95        | 89      |
| Minutes (guess)            | 5.7  | **2.4**  | 6.8       | 6.7     |
| Turns with a choice        | 34%  | **50%**  | 35%       | 38%     |
| Winner was once far behind | 37%  | 15%      | 38%       | **75%** |
| Leader at first death wins | 41%  | 53%      | 39%       | 39%     |
| Rounds without drama       | 16%  | **3%**   | 7%        | 31%     |
| Turns taken by the dead    | 0    | 0        | **7.4**   | 0       |

The solver can't handle ghosts, so in b the living play perfect core.

**a. Schmeiß weiter.** _Burn a life to throw the count at someone as it is._

-   For: shorter, and the hand-over finally hurts. No habit wins: never throwing wins 9%, always throwing at the leader 16
    to 18%. Even at 15, perfect players turn it down four times in ten.
-   Against: "owe drahn" itself gets rare, 1.7 times a round instead of 15. Big stacks bully small ones. With two players
    it's over in 8 rolls.

**b. Die Toten drehen mit.** _From 10 up the dead turn it up by one or leave it, and if the next player dies, they're back
with one life._

-   For: the dead stay in the game and hold a grudge. About two come back per round.
-   Against: cranking or not makes no measurable difference to winning. It's mood, not strategy, and it makes a long game
    longer.

**c. Aufdrahn.** _Survive a roll to 10 or more and you may roll again; survive that and you swap lives with someone who has
more._

-   For: a real temptation. Never pushing wins 16%, always 13%, only at 10 22%.
-   Against: leading means less, and it's longer. Quiet rounds double, though my measure doesn't count a swap as drama.

## Killed, but playable at `?v=name`

| Idea                                           | Why                                                       |
| ---------------------------------------------- | --------------------------------------------------------- |
| `point`: survive again, pick who plays on      | Not worth the risk: 0.3 pushes a round                    |
| `steal`: survive again, steal a life           | The answer is nearly always "at 10 yes, above no"         |
| `fifteen`: hit 15, everyone else loses a life  | No new choice. Best runner-up: 67 rolls, two hits a round |
| `haunt`: die with one player, return with them | One click, then waiting again                             |
| `inherit`: the dying hand on their count       | Changes little                                            |
| `up`: throw only at someone with more lives    | Fair, but 72 rolls, and nobody can throw it back          |

## Verdict

Ship **a** as a party mode next to the core, never instead of it. Try **c** second. I doubt **b**: play it for the mood. Add
`&lives=4` to b or c for rounds about a fifth shorter.

No simulation can tell whether throwing 14 at a friend is as funny as it sounds.
