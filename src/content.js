"use strict";

// Firefox does not allow "§" in extension shortcuts, so Cmd+§ is caught here.
// On Mac ISO keyboards the key reports as IntlBackslash or Backquote.
const SECTION_CODES = new Set(["IntlBackslash", "Backquote"]);

window.addEventListener(
  "keydown",
  (event) => {
    const onlyMeta = event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    if (!onlyMeta) return;
    if (event.key !== "§" && !SECTION_CODES.has(event.code)) return;

    event.preventDefault();
    event.stopPropagation();
    browser.runtime.sendMessage({ type: "switch-last-tab" });
  },
  true
);
