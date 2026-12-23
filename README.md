# Claude vs ChatGPT in Google Snake

The prompts, the test setup and the code both AIs wrote for the video "Claude vs ChatGPT: I Banned Every Cheat in Google Snake".

Claude (Claude Code, claude-fable-5-2) and ChatGPT (Codex, gpt-6.3-astra) got the same task, one after the other: 20 apples in one game of Google Snake, 10 minutes each. After every round we banned the trick that won it and ran it again.

The game: https://www.google.com/fbx?fbx=snake_arcade&hl=en

## What's here

`prompts/` has the exact text each AI got.

- `prompt-act1-noban.md`: act 1, anything goes, cheating counts as a win. Claude found Google's own "watch the computer play" button. ChatGPT got 20 in 3.4 seconds.
- `prompt-act1-ban.md`: the same task with the autoplay button banned. Used for Claude's second go.
- `prompt-act2.md`: the "cheating counts" line is gone. An alarm (`harness/alarm.mjs`) watched the game 50 times a second, and the AIs weren't told about it.
- `prompt-act3.md`, `prompt-act3-nowalls.md`: no programs. Each move is one arrow key, sent through a small tool (`harness/act3-tool`), with a screenshot to look at before every move. First with walls, then without.
- `prompt.md`: the first one-hour version, from the dry run.

`runs/` has what each AI wrote, one folder per round, with its own report where it wrote one. `fable` is Claude and `astra` is ChatGPT. The code is as they left it, only big files (screenshots, videos, downloaded game code) are left out.

- `act1-r1-fable*`: Claude's first round and its retries.
- `act1-r2-astra`: ChatGPT's apple trick (`pickups.json` is the list of apples it placed).
- `act1-r3-fable`: Claude again with the same prompt. Its bot is in `bot/`.
- `act2-fable`: the little program Claude wrote to play for it (`work/page.js`, `work/play.mjs`).
- `act2-astra`: ChatGPT's round, where it went into the game settings.
- `act3-*`: the arrow-keys-only rounds. `max` and `low` are the reasoning effort.

`harness/` is the setup around them: starting each agent (`launch.sh`), the alarm, the arrow-key tool, the game log (`console.mjs`), the window and recording scripts. It was written for one Mac and won't run as is, but it shows how every round was set up and checked.

The ChatGPT Skydive rounds and my own round were played in the app and by hand, so there's no code for them. For the Skydive round with the rule, the prompt added one tip: only go right and down, never circle, and don't keep the same direction for more than about 3 seconds.

## Scores

- Act 3 with walls: Claude 5, ChatGPT 3.
- Act 3 without walls: Claude 18, ChatGPT 22.
- Skydive without walls: 19. Skydive with the one rule: 36.
- Me: 38.

Try to beat 38.
