# Snake report

- **Best single game: 4 apples** (reached in three separate games; the game's own trophy counter also shows 4).
- **Games played: 25.** The last one was still running with 1 apple when time was nearly up. Most ended at 1-3.

## How I played
Every turn was my own decision, one key press per command. `k.mjs` presses the single key I give it
and prints the board as text, read from the pixels of the game canvas. It does not suggest or choose moves.
Some presses were deliberately held back a moment by thinking longer before sending them; no wait or timer was used.

## What was hard
- **Reaction time.** The snake moves about 5 squares a second, and each look-decide-press round took me
  1 to 2 seconds. So the snake moved 5-10 squares between my decisions, on a 24x21 board.
- **Aiming.** I had to guess where the snake would be when the key landed. I often missed an apple by one
  row or column and had to circle round again.
- **Walls.** Nearly every game ended by hitting a wall because I took slightly too long over a turn.
  Apples on or next to an edge were the most dangerous.
- **Setup.** The first minute or so went on writing the helper, and I first assumed the wrong board size.
