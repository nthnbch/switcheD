"use strict";

const MAX_HISTORY = 100;
const MAX_PREVIEWS = 7; // same as Firefox's Ctrl+Tab panel
const PANEL_DELAY = 200; // ms before the panel shows; a quick tap switches without it
const THUMB_WIDTH = 480; // device px

/** Most recently used tab ids per window, most recent last. @type {Map<number, number[]>} */
const history = new Map();
/** Thumbnail data URLs per tab. @type {Map<number, string>} */
const thumbs = new Map();

/* ---------- MRU history ---------- */

function forget(windowId, tabId) {
  const list = history.get(windowId);
  if (list) history.set(windowId, list.filter((id) => id !== tabId));
}

function record(windowId, tabId) {
  forget(windowId, tabId);
  const list = history.get(windowId) ?? [];
  list.push(tabId);
  if (list.length > MAX_HISTORY) list.shift();
  history.set(windowId, list);
}

/**
 * Visible tabs of a window in most-recently-used order, active tab first.
 * Tabs never seen by the extension (e.g. after a restart or an update) are
 * ordered by lastAccessed, so the list is never empty after a reload.
 */
async function mruTabs(windowId) {
  const tabs = await browser.tabs.query({ windowId, hidden: false });
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const ordered = [];
  const active = tabs.find((t) => t.active);
  if (active) ordered.push(active);
  for (const id of [...(history.get(windowId) ?? [])].reverse()) {
    const tab = byId.get(id);
    if (tab && tab !== active) ordered.push(tab);
  }
  const seen = new Set(ordered);
  const rest = tabs
    .filter((t) => !seen.has(t))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  return ordered.concat(rest);
}

/* ---------- thumbnails ---------- */

async function capture(tab) {
  if (!tab?.width || tab.discarded) return;
  try {
    const url = await browser.tabs.captureTab(tab.id, {
      format: "jpeg",
      quality: 70,
      scale: Math.min(1, THUMB_WIDTH / tab.width),
    });
    thumbs.set(tab.id, url);
    return url;
  } catch {
    // privileged page or tab not rendered: keep the placeholder
  }
}

const captureTimers = new Map();
function captureSoon(tabId, delay = 500) {
  clearTimeout(captureTimers.get(tabId));
  captureTimers.set(
    tabId,
    setTimeout(async () => {
      captureTimers.delete(tabId);
      if (session) return; // never capture the panel itself
      const tab = await browser.tabs.get(tabId).catch(() => null);
      if (tab?.active) capture(tab);
    }, delay)
  );
}

/* ---------- switch session (hold Cmd, press § to cycle, release to switch) ---------- */

/**
 * @type {null | {tabId:number, windowId:number, tabs:object[], index:number,
 *   shown:boolean, timer:number|undefined}}
 */
let session = null;

function toPanel(tab) {
  return { id: tab.id, title: tab.title || tab.url || "", favIconUrl: tab.favIconUrl || "", thumb: thumbs.get(tab.id) || "" };
}

function sendToPanel(message) {
  if (!session) return;
  browser.tabs.sendMessage(session.tabId, message, { frameId: 0 }).catch(() => {});
}

async function showPanel() {
  if (!session || session.shown) return;
  clearTimeout(session.timer);
  session.shown = true;
  const s = session;
  const current = s.tabs[0];
  const zoom = await browser.tabs.getZoom(s.tabId).catch(() => 1);
  if (session !== s) return;
  sendToPanel({
    type: "panel-show",
    tabs: s.tabs.map(toPanel),
    index: s.index,
    zoom,
    aspect: current.height && current.width ? current.height / current.width : 0.625,
  });
  // Fill in previews we don't have yet; Firefox can render background tabs that are still loaded.
  for (const tab of s.tabs) {
    if (thumbs.has(tab.id) || tab.id === s.tabId) continue;
    capture(tab).then((thumb) => {
      if (thumb && session === s) sendToPanel({ type: "panel-thumb", id: tab.id, thumb });
    });
  }
}

async function start(sender, step) {
  const tab = sender.tab;
  if (!tab?.active) return;
  const all = await mruTabs(tab.windowId);
  if (all.length < 2) return;
  const tabs = all.slice(0, MAX_PREVIEWS);
  // Refresh the current tab's thumbnail before the panel covers it.
  await Promise.race([capture(tab), new Promise((r) => setTimeout(r, 120))]);
  session = {
    tabId: tab.id,
    windowId: tab.windowId,
    tabs,
    index: step > 0 ? 1 : tabs.length - 1,
    shown: false,
    timer: undefined,
  };
  const s = session;
  s.timer = setTimeout(() => session === s && showPanel(), PANEL_DELAY);
}

function move(step) {
  const n = session.tabs.length;
  session.index = (session.index + step + n) % n;
  if (session.shown) sendToPanel({ type: "panel-select", index: session.index });
  else showPanel(); // a second press while holding shows the panel at once, like Firefox
}

function end() {
  const s = session;
  session = null;
  if (!s) return null;
  clearTimeout(s.timer);
  if (s.shown) browser.tabs.sendMessage(s.tabId, { type: "panel-hide" }, { frameId: 0 }).catch(() => {});
  return s;
}

async function commit(index) {
  const s = end();
  if (!s) return;
  const target = s.tabs[index ?? s.index];
  if (!target || target.id === s.tabId) return;
  try {
    await browser.tabs.update(target.id, { active: true });
  } catch {
    // tab closed meanwhile: fall back to the next one in MRU order
    forget(s.windowId, target.id);
    const tabs = await mruTabs(s.windowId);
    if (tabs[1]) await browser.tabs.update(tabs[1].id, { active: true }).catch(() => {});
  }
}

/** Quick switch to the previous tab, used by the keyboard command (Alt+Q). */
async function switchToLastTab(windowId) {
  end();
  if (windowId === undefined) {
    const win = await browser.windows.getLastFocused();
    windowId = win.id;
  }
  const tabs = await mruTabs(windowId);
  for (const tab of tabs.slice(1)) {
    try {
      await browser.tabs.update(tab.id, { active: true });
      return;
    } catch {
      forget(windowId, tab.id);
    }
  }
}

async function handle(message, sender) {
  const fromSession = session && sender.tab?.id === session.tabId;
  switch (message?.type) {
    case "next":
    case "prev": {
      const step = message.type === "next" ? 1 : -1;
      if (fromSession) move(step);
      else {
        end();
        await start(sender, step);
      }
      break;
    }
    case "select":
      if (fromSession && session.tabs[message.index]) {
        session.index = message.index;
        sendToPanel({ type: "panel-select", index: session.index });
      }
      break;
    case "commit":
      if (fromSession) await commit(message.index);
      break;
    case "cancel":
      if (fromSession) end();
      break;
  }
}

// Messages are handled one at a time so a fast press/release never races the setup.
let queue = Promise.resolve();
browser.runtime.onMessage.addListener((message, sender) => {
  queue = queue.then(() => handle(message, sender)).catch(console.error);
});

browser.commands.onCommand.addListener((name) => {
  if (name === "switch-last-tab") queue = queue.then(() => switchToLastTab()).catch(console.error);
});

/* ---------- tab events ---------- */

browser.tabs.onActivated.addListener(({ tabId, previousTabId, windowId }) => {
  record(windowId, tabId);
  if (session && (session.windowId === windowId || session.tabId === previousTabId)) end();
  captureSoon(tabId);
});
browser.tabs.onUpdated.addListener(
  (tabId, change, tab) => {
    if (tab.active && change.status === "complete") captureSoon(tabId, 300);
  },
  { properties: ["status"] }
);
browser.tabs.onRemoved.addListener((tabId, { windowId, isWindowClosing }) => {
  thumbs.delete(tabId);
  if (isWindowClosing) history.delete(windowId);
  else forget(windowId, tabId);
  if (session?.windowId === windowId) end();
});
browser.tabs.onDetached.addListener((tabId, { oldWindowId }) => forget(oldWindowId, tabId));
browser.tabs.onAttached.addListener((tabId, { newWindowId }) => {
  // keep it at the back of its new window's history until it's activated
  const list = history.get(newWindowId) ?? [];
  if (!list.includes(tabId)) history.set(newWindowId, [tabId, ...list]);
});
browser.windows.onFocusChanged.addListener(() => end());

/* ---------- startup ---------- */

async function init() {
  const tabs = await browser.tabs.query({});
  // Seed history from lastAccessed so switching works right after a restart.
  for (const tab of [...tabs].sort((a, b) => (a.lastAccessed ?? 0) - (b.lastAccessed ?? 0))) {
    record(tab.windowId, tab.id);
  }
  for (const tab of tabs) {
    if (tab.active) {
      record(tab.windowId, tab.id);
      captureSoon(tab.id, 0);
    }
  }
  // Tabs opened before install/update don't have the content script yet.
  for (const tab of tabs) {
    if (tab.discarded || !/^(https?|file|ftp):/.test(tab.url ?? "")) continue;
    browser.tabs
      .executeScript(tab.id, { file: "content.js", allFrames: true, matchAboutBlank: true, runAt: "document_start" })
      .catch(() => {});
  }
}
init();
