# Medieval Idle Adventures roadmap

Keep existing saves usable and rewards predictable before expanding gameplay or changing frameworks. Use disposable browser profiles and synthetic saves for every check.

## Gold and crews

Keep gold accumulation and quick assignments at the center of this game. A separate guild RPG is outside this roadmap. All current adventures return every traveler.

- [x] Add a live price and quantity for buying all affordable units of a single type. Preserve the individual controls and the saved starting price.
- [x] Move idle units to camp or an adventure in one action. Allow a mass return from camp. Preview manual and full-party rewards.
- [x] Add three recruits, two staffed jobs and three longer trips. Protect existing saves, offline earnings and crews already at work.
- [ ] Verify the new [browser checks](test/browser.mjs) at phone and desktop widths on the published revision. Confirm the second purchase, crew release, selected reward and long-trip controls.

## Automated checks

- [x] Run the [Node tests](README.md#save-and-offline-reward-tests) for new and legacy saves, delayed income, one-time adventure rewards, recruitment, adventure selection and recovery after storage errors.
- [x] Validate saves before paying offline rewards. Node checks cover newer formats, malformed values and units assigned twice. Temporary play must leave the original save untouched.
- [x] Run the [browser suite](README.md#browser-checks) at both viewport sizes after the save validation changes. A newer format must survive a manual save and reload unchanged. A failed read should show a warning and allow temporary play. Manual save, periodic saves and leaving the page must preserve the original save. Returning should restore 118 gold and 0.5 gold per second, then allow normal saving.

The [hosted check on `7bb1cb0`](https://github.com/ericpker/medieval-idle-adventures/actions/runs/50595444299) passed at 390×844 and 1280×900 in sandboxed Chrome 158.0.8127.88. This run used controlled time and an injected read error. The checks below require a manual run.

## Browser checks still needed

The [manual workflow](README.md#full-storage-and-background-checks) exercises both scenarios in a disposable Chrome profile. Record the observed results after it runs.

- [ ] Block site storage in a disposable profile after saving. Reopen the game, check the warning and play temporarily. Restore access without clearing site data and reload. Confirm the original units and gold return, including any elapsed camp income. The automated test injects one read error and leaves writes available. Browser settings may deny access to the entire storage API.
- [ ] Follow the [background tab check](README.md#stability-first) with a real clock. Verify one Minor Loot Run reward and the correct camp earnings after resuming and reloading. Controlled ticks do not exercise browser throttling.

Record the tested revision, browser version and outcome when completing each browser check. Resolve save loss or duplicate rewards before adding gameplay.

## Game icon

- [x] Use the [castle and flag](icon.svg) as the website favicon. Inspect the mark at 16 and 80 pixels.
- [x] Confirm the [browser check](test/browser.mjs) decodes the SVG at both viewport sizes.
- [ ] Verify the published site shows the castle in its browser tab.
