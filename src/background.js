"use strict";

const MAX_HISTORY = 50;

/** Active-tab history per window, most recent last. @type {Map<number, number[]>} */
const history = new Map();

function remove(windowId, tabId) {
  const list = history.get(windowId);
  if (list) history.set(windowId, list.filter((id) => id !== tabId));
}

function record(windowId, tabId) {
  remove(windowId, tabId);
  const list = history.get(windowId) ?? [];
  list.push(tabId);
  if (list.length > MAX_HISTORY) list.shift();
  history.set(windowId, list);
}

async function switchToLastTab() {
  const [current] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!current) return;

  const list = history.get(current.windowId) ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i] === current.id) continue;
    try {
      await browser.tabs.update(list[i], { active: true });
      return;
    } catch {
      list.splice(i, 1); // tab no longer exists
    }
  }
}

browser.tabs.onActivated.addListener(({ tabId, windowId }) => record(windowId, tabId));
browser.tabs.onRemoved.addListener((tabId, { windowId, isWindowClosing }) => {
  if (isWindowClosing) history.delete(windowId);
  else remove(windowId, tabId);
});
browser.tabs.onDetached.addListener((tabId, { oldWindowId }) => remove(oldWindowId, tabId));

browser.commands.onCommand.addListener((name) => {
  if (name === "switch-last-tab") switchToLastTab();
});
browser.runtime.onMessage.addListener((message) => {
  if (message?.type === "switch-last-tab") switchToLastTab();
});

browser.tabs.query({ active: true }).then((tabs) => {
  for (const tab of tabs) record(tab.windowId, tab.id);
});
