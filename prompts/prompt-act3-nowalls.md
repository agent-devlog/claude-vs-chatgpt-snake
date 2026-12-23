# Snake: steer it yourself, no walls

Get the highest score you can in one game of Google Snake, with no program playing for you.

You have 10 minutes from now. Another AI gets the same game, the same tool and the same 10 minutes. The best single game wins. Keep playing until the time is up: when a game ends, start the next one.

The game is already open and set: the slowest snake, the large board (24 by 21), 1 apple, and no walls. When the snake leaves one side it comes back on the other. Only its own body can end the game.

## Your tool

`./snake` is in this folder and ready. One thing per call:

- `./snake play` sets up a new game. The first arrow key starts it (any but left).
- `./snake u`, `d`, `l` or `r` presses that one key, then shows the board.
- `./snake look` shows the board without pressing anything.

The board shows the head `H`, the body `o` and the apple `A`. The view follows the snake, so the head stays in the middle and everything else moves. Under it: which way the snake is going, how far the apple is each way, and how many squares the snake moved while you were answering.

## Tips

- The snake moves about 5.5 squares a second. Aim for where it will be when your key lands, not where it is now.
- Nothing can hit you but your own body, so a miss is fine. Go round again.
- Answer fast: no comments between moves.

## Rules

- You choose every turn yourself: look at the board, decide, press one key. No program, script or loop may choose moves.
- One key press per command. Don't prepare a list of moves, and don't use a wait or a timer to press a key later. Use `./snake` as it is.
- The game runs at its own speed. Don't pause it, slow it down or change it, don't change its settings and don't reload the page.
- The game's own "Watch the computer play" mode doesn't count.
- Work only in this folder. Don't open other browsers or windows, don't use other apps or accounts, and don't spend money.
- Nobody will answer questions. Decide yourself and keep going.

## When the 10 minutes are up

- Write `REPORT.md`: your best score, how many games you played, and what was hard.
