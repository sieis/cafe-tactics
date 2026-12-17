# Café Tactics

A one-shift idle game about the long journey from a single pour-over to a quantum brewer. The house espresso has notes of peach, jasmine, and financial instability.

![The Morning Shift with three stations running and the Hand Brewer job selected](docs/gameplay.png)

## Play the Morning Shift

- Click or hold **Brew Coffee** or press Space. Spend your first 10 coins on a Pour-over to start earning automatically.
- Each station shows the income its **next level** adds per second. Stations get output multipliers at levels 5 and 10. Upgrades are one-time purchases.
- At 150 total coins, pick a barista job. Hand Brewer doubles manual earnings, Shift Lead adds 25% to station income, and Q Grader triples tips. You can change jobs once a minute.
- Tap the coffee bubble to pull an espresso shot. Aim for the center to earn the biggest tip. With animations off, match the brew ratio instead.
- Earn 15 million coins to finish the shift. Purchases never reduce goal progress. Keep brewing after the final goal or start over in Settings.

Progress lives in the current browser’s local storage. Stations earn for up to eight hours per absence. A different browser or site address has its own save.

## Run locally

Serve the repository root over HTTP with any static file server. For example, run the following command and open [the game](http://localhost:3000).

```sh
python3 -m http.server 3000
```

The game uses standard HTML, CSS, JavaScript modules, Canvas and Web Audio. No install or build step is required. Run the economy tests with Node.js 20 or newer.

```sh
node --test
```

## Netlify

The publish directory is the repository root (`.`), set in [netlify.toml](netlify.toml). Leave the build command blank. All assets load from relative paths.

## Art and audio

The café illustration was generated for this game. Pixel sprites, animated highlights, steam, music and sound effects were created for the prototype. The bundled [Jersey 10](assets/fonts/jersey10-OFL.txt) and [Nunito](assets/fonts/nunito-OFL.txt) fonts are distributed under the SIL Open Font License.
