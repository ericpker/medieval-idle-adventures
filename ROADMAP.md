# Medieval Idle Adventures roadmap

Keep existing saves usable and rewards predictable before expanding gameplay or changing frameworks. Use disposable browser profiles and synthetic saves for every check.

## Gold and crews

Keep gold accumulation and quick assignments at the center of this game. A separate guild RPG is outside this roadmap. All current adventures return every traveler.

- [x] Add a live price and quantity for buying all affordable units of a single type. Preserve the individual controls and the saved starting price.
- [x] Move idle units to camp or an adventure in one action. Allow a mass return from camp. Preview manual and full-party rewards.
- [x] Add three recruits, two staffed jobs and three longer trips. Protect existing saves, offline earnings and crews already at work.
- [x] Verify the new [browser checks](test/browser.mjs) at phone and desktop widths on the published revision. Confirm the second purchase, crew release, selected reward and long-trip controls.

## Automated checks

- [x] Run the [Node tests](README.md#save-and-offline-reward-tests) for new and legacy saves, delayed income, one-time adventure rewards, recruitment, adventure selection and recovery after storage errors.
- [x] Validate saves before paying offline rewards. Node checks cover newer formats, malformed values and units assigned twice. Temporary play must leave the original save untouched.
- [x] Run the [browser suite](README.md#browser-checks) at both viewport sizes after the save validation changes. A newer format must survive a manual save and reload unchanged. A failed read should show a warning and allow temporary play. Manual save, periodic saves and leaving the page must preserve the original save. Returning should restore 118 gold and 0.5 gold per second, then allow normal saving.

The [hosted check on `ba65024`](https://github.com/ericpker/medieval-idle-adventures/actions/runs/50885778204) passed at 390×844 and 1280×900 in sandboxed Chrome 158.0.8127.88. This run used controlled time and an injected read error.

## Storage and background checks

The [extended workflow](README.md#full-storage-and-background-checks) exercises both scenarios in a disposable Chrome profile. Record the tested revision and browser when repeating these checks.

- [x] Block site storage, verify the warning and play temporarily. Restore access without clearing the original save. [Chrome 158 on `ba65024`](https://github.com/ericpker/medieval-idle-adventures/actions/runs/50922789835) restored the units and camp income before the separate tab check timed out.
- [x] Follow the [background tab check](README.md#stability-first) with a real clock. In a local Firefox 162.0.2 trial of `ba65024`, the game stayed hidden for 62 seconds, paid camp income plus one 85 gold reward and preserved the result after reload. The Chrome check now turns off focus emulation so switching tabs can hide the game.

Resolve save loss or duplicate rewards before adding gameplay.

## Game icon

- [x] Use the [castle and flag](icon.svg) as the website favicon. Inspect the mark at 16 and 80 pixels.
- [x] Confirm the [browser check](test/browser.mjs) decodes the SVG at both viewport sizes.
- [x] Verify the published site shows the castle in its browser tab. Confirmed in Firefox 162.0.2 at `ba65024`.
