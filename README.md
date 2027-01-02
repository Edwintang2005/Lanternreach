# Catan: Lanternreach edition

An online board game for 2 to 6 players, inspired by Catan. Settle floating islands above a sea of cloud, link them with roads, raise lighthouses and be the first to 10 victory points. It uses Catan's resources, cards and rules, with its own pieces, art and maps. It's a fan project, and isn't made or endorsed by the makers of Catan.

Starting a game needs the host passcode. Friends join with an invite link or a game code, with no account needed.

![A four-player game, with the board in the middle, the players and log on the right, and your hand along the bottom](docs/game.webp)

### On a phone

<p align="center">
  <img src="docs/phone-join.webp" alt="The start page on a phone, with a box for the game code" width="32%">
  <img src="docs/phone-lobby.webp" alt="The lobby on a phone, with the players, game code and colours" width="32%">
  <img src="docs/phone-game.webp" alt="A game on a phone, with the board above your hand and buttons" width="32%">
</p>

### The lobby

![The lobby, with players, the game code and colours beside the board everyone will play on](docs/lobby.webp)

### The end of a game

![The results, showing where each player's victory points came from](docs/victory.webp)

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or later.

1. Install the packages:

   ```bash
   npm install
   ```

2. Create a file called `.dev.vars` in this folder, with a passcode of your choice:

   ```
   HOST_PASSCODE=choose-something
   ```

3. Start the game, then open <http://localhost:5173>:

   ```bash
   npm run dev
   ```

When running locally, each browser tab is a separate player, so you can try a whole game by yourself.

## Host a game

1. Open the site and sign in with the host passcode. You stay signed in for a week.
2. Choose **Start a game**, then enter your name to take a seat.
3. Pick a map. Five or six players need one of the larger maps. The background shows the board you'll play on, and each map suggests a bank size. You can also set how many victory points win, how many resources a 7 costs, and the time limit for each turn, which starts at 60 seconds.

   Games are to 10 victory points unless you choose another target, from 8 to 12. Six players take about as many turns to reach 9 as four players take to reach 10.

   You can also choose **Fair dice**. Instead of rolling freely, the game deals from a shuffled deck of all 36 possible rolls, like Catan's Event Cards, so there are fewer long streaks. It reshuffles with five left, so nobody can work out the next roll.

   The robber starts with Catan's rule: on a 7, anyone holding more than 7 resources loses half. You can raise the safe hand to 9, 11 or 13, or change the loss to a third or nothing. This helps most with five or six players, who lose about twice as many as four do under the standard rule.
4. Send your friends the invite link, or read them the game code to type in on the start page. They can look through all the maps, but only you can choose one. Everyone picks a colour and chooses **I'm ready**, then you can start. Changing the settings means everyone has to say they're ready again. Colours can't change once the game starts.

Good to know:

- Anyone with the link or code can take an open seat until the game starts. After that, they can watch. People watching never see anyone's hand or hidden cards, and the players can see how many are watching. You can remove people from the lobby, and they can leave.
- Only whoever started the game gets its host controls. Anyone else who knows the passcode joins as an ordinary player. The controls stay with the browser the game was started in, so you can't manage it from another device.
- Roll with the button or by clicking the dice.
- Each player has 15 roads, 5 towns and 4 lighthouses. Everyone buys development cards from one deck of 25, or 34 on the maps for six.
- Drag the map to move it, and scroll or pinch to zoom. On a wide screen you can slide it to either side. The button above **+** puts it back in the middle.
- Refreshing the page or losing connection keeps your seat, as long as you come back in the same browser.
- Nobody can play or skip someone else's turn, not even the host. If a player's time runs out, the game itself makes the simplest moves for them: it rolls, moves the robber if it has to and ends the turn.
- If you turn the time limit off, that only happens to a player who has lost connection for two minutes while the game is waiting for them. After that, their turns pass within seconds until they come back, which they can do at any time.
- A trade offer closes by itself once everyone else has turned it down. A counter-offer keeps it open.
- If someone is still connected but not playing, the host can set a time limit during the game from **Settings**.
- The clock stops while nobody is connected.
- After a game, **Play again** takes everyone back to the lobby, where you can change the settings and people can join or leave.
- The host can end a game early from **Settings**, which takes everyone back to the lobby with no winner.
- The host can also close the room, from the lobby or **Settings**. This deletes it for good. Otherwise, rooms are deleted after 48 hours without activity.

The rules are in the game, under **How to play**.

## Maps

| Map | Islands | Players | What it's like |
| --- | --- | --- | --- |
| Lanternreach | 21 | 2 to 4 | A pinwheel with three short arms |
| First Isle | 18 | 2 to 4 | A homage to Catan: its classic layout, docks and numbers, with the Eye as the desert |
| Long Drift | 18 | 2 to 4 | A long, thin chain where roads meet early |
| Crescent | 21 | 2 to 4 | A moon around a wide bay |
| Lantern Moth | 24 | 2 to 4 | Two broad wings that only meet beside the Eye |
| Great Isle | 28 | 2 to 6 | Catan's 5–6 player layout, docks and numbers, with two gaps as the deserts |
| Six Winds | 30 | 2 to 6 | A great wheel with an arm for everyone |
| Halo | 30 | 2 to 6 | A ring around a huge gap, with no short cuts |
| Skylace | 30 | 2 to 6 | A net of islands full of holes |

The smaller maps use the card mix from Catan, and the larger ones use the mix from its 5–6 player extension. Every game deals a new board, and every board is checked before you see it:

- Two gold numbers (6 and 8), two equal numbers, or a 2 and a 12 never touch.
- No three islands of one resource sit together.
- No resource gets mostly good or mostly poor numbers.
- If everyone takes the best starting corner left on their turn, nobody ends up more than one pip (one chance in 36) ahead.

To add a map, give its shape in `shared/board.ts` and what it's dealt from in `shared/engine.ts`.

## Put it online

The game runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/) and is built to fit the free plan.

1. Create a Cloudflare account, then approve access for this computer:

   ```bash
   npx cf auth login
   ```

2. Create a file called `.env.live` with a passcode for the live site. Make it long, and different from your local one:

   ```
   HOST_PASSCODE=a-long-passcode-only-you-know
   ```

3. Publish. Use the same command for later updates:

   ```bash
   npm run deploy -- --secrets-file .env.live
   ```

If you've connected the repository to Cloudflare, every push to `main` publishes too.

Avoid publishing during a game, because it can briefly disconnect everyone.

## Passcodes

- `.dev.vars` and `.env.live` are ignored by Git. Never commit them or put a passcode in the code.
- To change the live passcode, edit `.env.live` and publish again. This signs out every host, but games they've already started stay theirs.
- Each address gets about five attempts a minute.
- If the passcode leaks, someone could start games on your Cloudflare account. They couldn't see your account, or find or control your games.

## Working on the code

| Folder | What's in it |
| --- | --- |
| `shared/` | Maps, rules and message types, used by both the browser and the server |
| `worker/` | The host sign-in and the game rooms |
| `src/` | The board, interface and sound |
| `test/` | Rules tests, including hundreds of simulated games |

```bash
npm run check
```

```bash
npm test
```

The server rolls the dice, checks every move and sends each player only what they're allowed to see.
