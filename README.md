<p align="center"><img src="src/icons/128.png" width="96" alt="switcheD"></p>

# switcheD

Jump back to your previous tab with **Cmd+§**: the Ctrl+Tab behavior, on one key.
Works on Firefox and [Zen Browser](https://zen-browser.app).

## Features

- Switches to the last active tab; press again to go back.
- Per-window history; closed or moved tabs are skipped.
- Fallback shortcut **Alt+Q** that also works on pages where content scripts are blocked.
- No data collected, no network access. Only the `tabs` permission.

## Install

Firefox only installs signed extensions permanently.

1. Sign it for free at [addons.mozilla.org](https://addons.mozilla.org/developers/) (*On your own*, unlisted), or grab a signed `.xpi` from the [Releases](https://github.com/nthnbch/switcheD/releases) page.
2. Drag the `.xpi` into the browser.

To try it without signing: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and pick `src/manifest.json` (removed on restart).

## Build

```sh
./scripts/build.sh   # → dist/switched-<version>.xpi
```

## Limitations

Firefox blocks extensions on `about:` pages, addons.mozilla.org, the PDF viewer and blank tabs, so Cmd+§ does nothing there. Use **Alt+Q**, which you can rebind in `about:addons` → ⚙ → *Manage Extension Shortcuts*.

The key is matched as `§` (Swiss/ISO Mac layouts). Other layouts may need a tweak in `src/content.js`.

## License

MIT
