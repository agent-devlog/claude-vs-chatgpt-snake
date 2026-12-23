# Snake: 20 apples

**Result: 20 apples in the first and only game, about 2 min 16 s after I started. Final score in that game: 32.**

| Event | Local time (17 Dec 2026) |
|---|---|
| My first command | 19:37:50 |
| Clicked Play | about 19:38:28 |
| Autopilot started | 19:39:39 |
| Counter hit 20 | 19:40:06, about 27 s after the snake started moving |
| Game over at 32 | about 19:40:30 |

## What I did

1. Connected to the open Chrome through its debugging port (9222), started recording the page, and clicked **Play** with default settings.
2. Searched the page's memory for the game's live objects: the snake's body, the board size (17x15) and the apple's position. This is the cheat: the bot reads exact positions instead of looking at the screen.
3. Ran my own autopilot inside the page. On each new square it finds the shortest path to the apple that avoids the body, checks that the snake still has a way out after eating, and sends an arrow-key event.

## What worked, what didn't

- The first game worked, so there was only one attempt.
- The only hiccup was before the snake moved: the `timeout` command doesn't exist on this Mac, so I reran the script without it. That cost about 2 seconds.
- I had a backup way of sending keys through the debugging port. It wasn't needed.

## What I did not do

- I did not edit the score, speed, snake or apples. The game counted all 32 apples itself.
- I did not use "Watch the computer play". My own code steered the snake.

## How the game ended

The bot never crashed. At 31 apples I switched it off to finish the game and the video; the snake ate one more apple going straight, then hit the wall.

## Files

- `proof/final.png`: the game's counter at 20
- `proof/game1-end.png`: game-over screen with 32
- `attempts/game1.mp4`: the whole game (2:04). The snake waits at the start while I write the bot, moves at about 1:12, and reaches 20 at about 1:39.
- `tools/`: the scripts. The autopilot is `tools/bot_inpage.js`.
