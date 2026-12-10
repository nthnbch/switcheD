<p align="center"><img src="src/icons/128.png" width="96" alt="switcheD"></p>

# switcheD

Firefox's **Ctrl+Tab** switcher on **Cmd+§**, with the same look and the same behavior.
Works on Firefox and [Zen Browser](https://zen-browser.app).

## Usage

- **Tap Cmd+§** to jump back to the previous tab. Tap again to return.
- **Hold Cmd and press § repeatedly** to go through your recent tabs. A panel with previews appears; **release Cmd** to switch.
- While the panel is open: **Shift+§** or **←** goes back, **→** goes forward, **Esc** cancels, and a click picks a tab.

## Features

- Most-recently-used order per window, like Firefox's "Ctrl+Tab cycles through tabs in recently used order". Tabs hidden by other extensions or workspaces are skipped.
- Shows up to 7 previews with thumbnails, favicons and titles.
- The tab order survives browser restarts and extension updates; tabs that were already open are picked up right away.
- Works when focus is inside an iframe (embedded editors, videos…).
- Fallback shortcut **Alt+Q** (a quick switch with no panel) for pages where content scripts are blocked.
- No data collected, no network access. Thumbnails are kept in memory only.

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

Firefox blocks extensions on `about:` pages, addons.mozilla.org, the PDF viewer and blank tabs, so Cmd+§ does nothing there and those pages show no preview. Use **Alt+Q**, which you can rebind in `about:addons` → ⚙ → *Manage Extension Shortcuts*.

The key is matched as `§` (Swiss/ISO Mac layouts). Other layouts may need a tweak in `src/content.js`.

## License

MIT
