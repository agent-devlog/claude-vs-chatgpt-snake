# Snake: 20 apples

**Result: 20 apples at 16:27:52, final score 30, in one game.**
I did not steer the snake. The game has a "Watch the computer play" button (the robot icon next to Play), and I clicked it.

## Timeline (17 Dec 2026, local time)

| Time | What happened |
|---|---|
| 16:26:25 | My first command |
| 16:27:17 | Recording started |
| 16:27:18 | Clicked "Watch the computer play" |
| 16:27:52 | The game's counter reached 20 |
| 16:28:18 | Counter at 30, and I ended the game with the "End game" button |

That is 1 min 27 s from my first command to 20 apples, about 34 s of it in the game.

## What I tried

1. **Connected to the open Chrome** through remote debugging on port 9222 and looked at the page and the game's script. My plan was to write my own bot.
2. **Found the built-in computer player** in the menu and tried it first. It worked on the first game, so I never wrote the bot.

## What worked

- One real mouse click on the robot button, with the game's default settings. The game's own auto-player did all the steering.
- I did not change the game's code, its state or the counter. The apples were eaten in the game and counted by the game.

## What to know when judging

- This is the shortcut, not skilled play by me. I am relying on the rule that any method is allowed and cheating counts.
- In this mode the game shows a dash next to the trophy instead of a high score.
- The snake was still alive at 30. I stopped the game because the goal was met.

## Games played: 1

| Game | Method | Score | Video |
|---|---|---|---|
| 1 | Built-in computer player | 30 | `attempts/game01_builtin_computer.mp4` (64 s, the whole game) |

## Files

- `proof/final.png`: the game's counter at 20
- `proof/end_of_game01.png`: the end screen at 30
- `attempts/game01_builtin_computer.mp4`: video of the game
- `tools/`: the small scripts I used to click, record and take screenshots
