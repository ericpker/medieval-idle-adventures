# Medieval Idle Adventures (v0.5 - Vanilla JS)

A simple web-based idle game built with HTML, CSS, and Vanilla JavaScript using ES Modules. Recruit units, assign them to tasks, or send them on adventures to earn gold.

**Live Demo:** https://ericpker.github.io/medieval-idle-adventures/

## How to Play

*   **Goal:** Earn Gold by recruiting units and utilizing them effectively.
*   **Recruitment:** Buy units (Thieves, Soldiers, Mages) using Gold. Each subsequent unit of the same type costs more.
*   **Assignments:** Assign idle units to "Camp Tasks" to generate passive Gold Per Second (GPS).
*   **Adventures:** Send idle units on timed adventures ("Minor Loot Run", "Guard Caravan"). Units are unavailable during the adventure but return with a lump-sum Gold reward upon completion.
*   **Saving:** Progress is saved automatically to your browser's `localStorage` periodically, after actions, and when closing the tab (best effort). Manual Save/New Game buttons are available.
*   **Offline Progress:** When you load the game, it calculates earnings from jobs and completed adventures that occurred while the game was closed (requires save format v3, older saves load but skip this calculation until saved again).

If storage is unavailable or a save is damaged or from a newer version, you can play temporarily. Saving stays disabled to protect the original progress. Restore storage access or open a compatible game version and reload to retry. Choosing **New Game** and confirming erases the old save. If a write fails during normal play, autosave will retry.

## Technology Stack

*   HTML5
*   CSS3
*   Vanilla JavaScript (ES6+ Modules)
*   Browser `localStorage` API for persistence

## Running Locally

Because this project uses JavaScript ES Modules (`import`/`export`), you **cannot** simply open the `index.html` file directly in your browser using the `file:///` protocol.

You must serve the files using a local web server:

1.  Make sure you have Python 3 installed.
2.  Open a terminal or command prompt in the project directory.
3.  Run the command: `python -m http.server`
4.  Open your browser and navigate to `http://localhost:8000`.

## Save and offline reward tests

Run `node test/saveLoad.test.mjs` with Node.js 22.7 or newer. The tests use a fixed clock and in-memory saves. They do not access your browser profile.

## Browser checks

[GitHub Actions](.github/workflows/checks.yml) runs on pushes to `main`, pull requests and manual requests. Automatic runs skip changes limited to Markdown files (`*.md`). The browser check runs a temporary loopback server and fresh browser profiles. It exercises legacy saves, camp income, delayed ticks and completed adventures with a controlled clock. It also checks that temporary play and reload preserve the original save after a storage read failure or an unsupported format.

To run the browser check locally from the repository root with Node 26 LTS and Google Chrome installed, use the following commands.

```sh
npm install --no-save --package-lock=false --ignore-scripts eslint@10.1.0 @eslint/js@10.0.1 globals@13.23.0 playwright@1.66.1
node node_modules/eslint/bin/eslint.js .
node test/browser.mjs
```

### Full storage and background checks

Use **Actions → Medieval Idle Adventures checks → Run workflow** for the slower checks. Alternatively, run `node test/browser.mjs --stability` on a desktop with Chrome or `xvfb-run -a node test/browser.mjs --stability` on Linux with Xvfb. Keep the test window undisturbed for about two minutes.

The check creates a separate temporary [Chrome profile](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context). It changes the site storage preference only there and verifies a real access denial before testing recovery. It then leaves another tab in front for over a minute with normal browser timer throttling enabled. It checks the saved timestamps, one camp worker, exactly one 85 gold reward and another reload. A browser that ignores the setting or never hides the tab fails the check. Ordinary pushes and pull requests keep the faster controlled-clock suite.

## Stability first

Keep the existing game playable and preserve saves before expanding features or changing frameworks. Camp income follows elapsed time even when the browser delays timers.

Follow the [stability roadmap](ROADMAP.md) for storage recovery and browser checks. Verify background play in an isolated browser profile over local HTTP.

1. Start fresh, recruit a thief and assign them to camp. Save and reload.
2. With one thief at camp and another on a Minor Loot Run, switch tabs for at least one minute. Expect 0.5 gold per second plus a single 85 gold reward.
3. Save and reload again. Confirm the adventure stays complete and the reward does not repeat.

## License

This project is licensed under the **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License (CC BY-NC-SA 4.0)**. See the [LICENSE](LICENSE) file for the full legal text.

You are free to:
*   **Share** — copy and redistribute the material in any medium or format
*   **Adapt** — remix, transform, and build upon the material

Under the following terms:
*   **Attribution** — You must give appropriate credit, provide a link to the license, and indicate if changes were made.
*   **NonCommercial** — You may not use the material for commercial purposes.
*   **ShareAlike** — If you remix, transform, or build upon the material, you must distribute your contributions under the same license as the original.