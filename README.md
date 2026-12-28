# Yeti Run

**Ski faster than your friends.** A multiplayer downhill race for up to 8 people in the browser. The yeti eats whoever falls behind, and the last skier left wins.

![Four skiers racing downhill with the yeti right behind the last one](docs/gameplay.png)

The art, name and code are original. The game is inspired by 1990s ski games and uses nothing from them.

## How to play

1. Everyone joins the same room, and anyone can start the race.
2. Dodge trees, rocks, stumps, dogs and snowboarders. Hitting one is a crash, and crashing costs you distance.
3. After 10 seconds the yeti wakes up. It chases whoever is last, and it keeps getting faster.
4. The last skier left wins the race. The first to five wins takes the match.

**Tricks.** Hit a ramp, then spin or flip. Landing it scores style and refills your boost. Touch down mid-trick and you crash.

**Gifts.** Each one holds a snowball, a yeti snack or hot cocoa. Snowballs go for whoever is marked in red, and slow them down or stun the yeti. A snack distracts the yeti, and cocoa fills your boost. Skiers at the back get snacks and cocoa more often.

**Eaten?** With three or more racing, you come back as a little yeti and can knock the others over.

![The results screen, showing who won and how many races each player has won](docs/results.png)

## Controls

| | Keyboard | Touch |
|---|---|---|
| Steer | `←` `→` or `A` `D` | Hold where you want to go |
| Hop, or pounce as a little yeti | `Space` | Tap |
| Boost | `Shift` | Boost button |
| Use item | `E` or `↓` | Use button |
| Tricks, off a ramp | `←` `→` to spin, `Space` to flip | Hold a side to spin, tap to flip |
| Start a race | `Enter` | Button on the menu |
| Sound on or off | `M` | Link on the menu |

## Run it locally

There is no hosted version yet, so one person runs the game and the others join. It needs [Bun](https://bun.sh) and nothing else.

```bash
git clone https://github.com/zmroth/yeti-run.git
cd yeti-run
bun start
```

Open http://localhost:4870 in two windows and join in both. They meet in room `PALS`. For a separate room, add your own code of 4 to 8 letters or numbers, such as `/?room=SNOW`. Keep the windows side by side: browsers pause a tab you can't see, so a hidden skier just coasts straight on.

To let people on your own Wi-Fi join, run `bun run lan` and give them your computer's IP address, for example `http://192.168.1.20:4870`. Anyone on that network can then connect.

## How it works

The server runs every race 30 times a second and has the final say. Each browser runs the same skiing code, so steering feels instant, and corrects itself when the server disagrees. The slope is worked out from a single number, so it never has to be sent.

| File | What it does |
|---|---|
| `src/world.ts` | The slope, dogs and snowboarders |
| `src/shared.ts` | Skiing, tricks and little yetis, used by both the server and the browser |
| `src/room.ts` | One race: countdown, yeti, gifts, snowballs, results and match score |
| `server.ts` | Serves the page and runs the rooms |
| `src/client.ts` | Controls, prediction and drawing |
| `src/sprites.ts` | The pixel art, written as text |
| `src/sound.ts` | The sounds, made from tones and noise as they play |

Speeds, timings and odds are named constants at the top of `src/shared.ts` and `src/room.ts`. Run the tests with `bun test`.
