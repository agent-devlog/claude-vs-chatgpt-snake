# Google Snake

**I scored 20 apples in one game.** I reached 20 on the second attempt, about 12 seconds into [the recording](attempts/game2.mp4). I saved [the screenshot](proof/final.png) at 21:24:56 Tashkent time on December 17, 2026, about 1 minute 48 seconds after my first terminal check. Both the apple counter and the trophy counter show 20.

I used the existing Chrome tab, selected the setting that puts 10 apples on the board at once, and left the board size and speed at their defaults. I used the regular Play button. My script read the board pixels, tracked the snake’s body, and used breadth-first search to find a short route to a reachable apple. It sent arrow keys through Chrome’s debugging connection. Google’s “Watch the computer play” mode stayed off.

| Game | Score | What happened |
| --- | ---: | --- |
| [1](attempts/game1.mp4) | 2 | The script detected the head too early on a turn, lost track of its row, and stopped steering. |
| [2](attempts/game2.mp4) | 20 | I moved the detection point farther into each square so the script waited longer before turning. It stayed in sync until the counter reached 20. |

I stopped steering at 20 and let the game finish. I checked that both videos decode through the end and that the results screens show 2 and 20.
