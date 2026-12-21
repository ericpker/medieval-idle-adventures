# Medieval Idle Adventures

Build up a camp, hire crews and earn gold between visits. [Play in a browser](https://ericpker.github.io/medieval-idle-adventures/).

## How to Play

Start with 10 gold. Recruit a Thief and choose **Assign all idle** at camp. After 24 seconds of camp work you can afford a second Thief. Send that Thief on **Minor Loot Run** and leave the first at camp. A minute later you should have 115 gold.

- **Recruit** buys one unit. **Buy all** shows how many of that type you can afford and the total price. Each successive recruit costs 15% more than the base price compounded per unit owned, rounded up at each purchase.
- **Assign all idle** puts every available unit to work at camp. **Unassign all** returns only camp workers to idle. The individual + and − controls still work.
- The **Market Stall** needs a Thief and a Soldier. It earns 6 gold per second. The **Watchtower** needs two Soldiers and a Mage and earns 32. Release the full crew when you need them elsewhere.
- **Max** fills one unit type for an adventure. **Clear** removes that type. Compare the rewards, then choose **Start Adventure** for your selection or **Send all idle** for every available unit. The second button sends immediately, even if you entered a smaller selection. Neither button takes anyone already working or away.

Open **More recruits** for Rangers, Healers and Knights. **Longer adventures** pay the following bonuses over the camp wages each traveler would earn during the trip. They earn the payout once, on return.

| Adventure | Time away | +50% | +20% |
| --- | --- | --- | --- |
| Greenwood Trail | 5 minutes | Rangers and Thieves | All others |
| Deliver Remedies | 15 minutes | Healers and Mages | All others |
| Royal Escort | 60 minutes | Knights and Soldiers | All others |

## Saving and recovery

The browser stores progress in local storage. The game saves periodically, shortly after actions and when leaving the tab where possible. Choose **Save Game** before closing. Returning restores job income and pays completed adventures once. Saves older than v3 resume offline earnings after their first successful save. Older builds may refuse saves that use the new crews, recruits or adventures. Reopen the current version to keep playing.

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

Run both suites with Node.js 22.7 or newer. They use a controlled clock and in-memory saves.

```sh
node test/roads.test.mjs
node test/saveLoad.test.mjs
```

## Browser checks

[GitHub Actions](.github/workflows/checks.yml) runs on pushes to `main`, pull requests and manual requests. Automatic runs skip changes limited to Markdown files (`*.md`). The browser check runs a temporary loopback server and fresh browser profiles. It exercises older saves, bulk purchases, active crews, reward previews and short and long trips with a controlled clock. It also checks that temporary play and reload preserve the original save after a storage read failure or an unsupported format.

To run the browser check locally from the repository root with Node 26 LTS and Google Chrome installed, use the following commands.

```sh
npm install --no-save --package-lock=false --ignore-scripts eslint@10.1.0 @eslint/js@10.0.1 globals@13.23.0 playwright@1.66.1
node node_modules/eslint/bin/eslint.js .
node test/browser.mjs
```

### Full storage and background checks

Choose **Actions → Medieval Idle Adventures checks → Run workflow** on `main`. To include the same checks in an existing push to `main`, put `[stability]` in the tip commit message. Ordinary pushes and pull requests keep the faster Playwright suite. Automatic runs still skip Markdown-only changes.

For a local run, install the standard dependencies above first. Then run the following commands on a desktop with Chrome. On Linux with Xvfb, prefix the second command with `xvfb-run -a`. Leave the test window undisturbed for about two minutes.

```sh
npm install --prefix test --no-save --package-lock=false --ignore-scripts puppeteer-core@26.3.0
node test/browser.mjs --stability
```

The extended check uses [Puppeteer](https://pptr.dev/api/puppeteer.page.emulatefocusedpage) with focus emulation off so Chrome can hide the game when another tab takes focus. It uses a disposable profile, blocks site storage, verifies denial, then restores access to the original save. It leaves a second tab in front for over a minute with normal timer throttling enabled. It checks saved timestamps, camp income, exactly one 85 gold reward and another reload. A browser that ignores the storage setting or never hides the game fails the check.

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