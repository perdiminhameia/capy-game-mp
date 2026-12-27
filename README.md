# Capybara Springs

A cosy co-op game you play on your phone (or on a computer) over your
home Wi-Fi. One shared hot spring, one shared purse of coins, and you
can play alone or with someone else on a second phone.

## Starting the game

You need the computer that holds this folder to stay switched on while
you play — it runs the game in the background.

1. Open a terminal in the folder that contains this README.
2. Run:

   ```
   ./scripts/start.sh
   ```

   You can also run that command from any folder; it always finds the
   game in the right place and uses the Node program that comes with
   the game (it falls back to a `node` program if there is no
   `.runtime/node`).

3. Wait for a few lines to appear. They will include an address like:

   ```
   Open it on your phone (same Wi-Fi): http://192.168.1.23:8377/
   ```

   Keep the terminal window open. Closing it stops the game.

## Opening it on your phone

1. Make sure your phone and the computer are on the **same Wi-Fi**.
2. In your phone's browser (Safari on iPhone, Chrome on Android), type
   the address the terminal printed, exactly as shown, and press Go.
3. The game should open. If it does not, check that the terminal is
   still running and that both devices are on the same Wi-Fi.

You can also open the game on the computer itself with the
`http://127.0.0.1:8377/` address printed by the terminal.

## Adding it to your home screen

This makes it look and open like an app, without needing to install
anything from a store:

- **iPhone (Safari):** tap the Share button, then tap
  **"Add to Home Screen"**, then tap **Add**.
- **Android (Chrome):** tap the three-dot menu, then tap
  **"Add to Home screen"** (or **"Install app"** if you see it),
  then tap **Add**.

Then open the game from the new home-screen icon.

## Where your progress is saved

Your progress is saved automatically while you play. The save file is
in the folder:

```
data/save.json
```

inside the game folder (next to this README). A backup of the
previous save is kept as `data/save.bak.json`. You do not need to
touch either file — the game looks after them.

## Starting over from scratch

1. Stop the game first: go to the terminal and press **Ctrl + C**.
2. Delete the `data` folder in the game folder (or just the files
   `data/save.json` and `data/save.bak.json` inside it).
3. Start the game again with `./scripts/start.sh`.

The next time someone joins, the game will begin a brand-new game.
