"use strict";

// Injected at install/update and again by the manifest on reload: run once per frame.
if (!window.__switchedLoaded) {
  window.__switchedLoaded = true;

  /* ---------- keys (every frame) ---------- */

  // Firefox does not allow "§" in extension shortcuts, so Cmd+§ is caught here.
  // On Mac ISO keyboards the key reports as IntlBackslash or Backquote.
  const SECTION_CODES = new Set(["IntlBackslash", "Backquote"]);
  const isSection = (e) => e.key === "§" || e.key === "°" || SECTION_CODES.has(e.code);

  let engaged = false; // Cmd is held after a Cmd+§ in this frame
  const send = (message) => browser.runtime.sendMessage(message).catch(() => {});
  const swallow = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const release = (type) => {
    if (!engaged) return;
    engaged = false;
    send({ type });
  };

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.metaKey && !e.ctrlKey && !e.altKey && isSection(e)) {
        swallow(e);
        engaged = true;
        send({ type: e.shiftKey ? "prev" : "next" }); // auto-repeat keeps cycling, like Ctrl+Tab
        return;
      }
      if (!engaged) return;
      if (!e.metaKey) return release("commit"); // missed the Cmd keyup
      switch (e.key) {
        case "Escape":
          swallow(e);
          return release("cancel");
        case "Enter":
          swallow(e);
          return release("commit");
        case "ArrowRight":
        case "ArrowDown":
        case "Tab":
          swallow(e);
          return send({ type: e.shiftKey && e.key === "Tab" ? "prev" : "next" });
        case "ArrowLeft":
        case "ArrowUp":
          swallow(e);
          return send({ type: "prev" });
        case "Meta":
          return;
        default:
          swallow(e); // don't leak Cmd+key to the page while the switcher is open
      }
    },
    true
  );

  window.addEventListener(
    "keyup",
    (e) => {
      if (engaged && (e.key === "Meta" || !e.metaKey)) {
        swallow(e);
        release("commit");
      }
    },
    true
  );

  window.addEventListener("mousemove", (e) => engaged && !e.metaKey && release("commit"), true);
  window.addEventListener("blur", () => release("cancel"));

  /* ---------- panel (top frame only) ---------- */

  if (window === window.top) {
    let panel = null;

    const CSS = `
      :host { all: initial !important; }
      .panel {
        position: fixed; inset: 0; margin: auto; width: max-content; height: max-content;
        max-width: 96vw; box-sizing: border-box;
        padding: 20px 10px 10px;
        background: hsla(0, 0%, 40%, .85);
        -webkit-backdrop-filter: blur(20px) saturate(1.6);
        backdrop-filter: blur(20px) saturate(1.6);
        color: white;
        border-radius: 10px;
        box-shadow: 0 0 0 .5px rgba(0,0,0,.35), 0 10px 40px rgba(0,0,0,.35);
        font: 13px/1.3 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        display: flex; flex-direction: row; justify-content: center;
        user-select: none; cursor: default;
        animation: in 80ms ease-out;
      }
      @keyframes in { from { opacity: 0; } }
      .preview {
        display: flex; flex-direction: column; align-items: center;
        padding: 8px; margin: 0;
        border: 2px solid transparent; border-radius: .5em;
        text-shadow: 0 0 1px hsl(0,0%,12%), 0 0 2px hsl(0,0%,12%);
      }
      .preview.selected {
        background: rgba(0, 0, 0, .75);
        border-color: #45a1ff;
        text-shadow: none;
      }
      .canvas {
        position: relative;
        background: white center / cover no-repeat;
        box-shadow: 1px 1px 2px hsl(0,0%,12%);
        margin-bottom: 8px;
      }
      .canvas img.thumb { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
      .favicon {
        position: absolute; right: -6px; bottom: -2px;
        width: 32px; height: 32px; padding: 5px;
        background: #f9f9fa; border-radius: 4px;
        box-shadow: 0 0 2px rgba(0,0,0,.3);
        display: flex; align-items: center; justify-content: center;
        color: #333; font-weight: 600; font-size: 18px; text-shadow: none;
      }
      .favicon img { width: 32px; height: 32px; object-fit: contain; }
      .label {
        overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
        text-align: center;
      }
    `;

    const letter = (title) => (title.trim()[0] || "•").toUpperCase();

    function favicon(tab) {
      const box = document.createElement("div");
      box.className = "favicon";
      const fallback = () => (box.textContent = letter(tab.title));
      if (/^(https?|data):/.test(tab.favIconUrl)) {
        const img = document.createElement("img");
        img.src = tab.favIconUrl;
        img.onerror = () => {
          img.remove();
          fallback();
        };
        box.append(img);
      } else fallback();
      return box;
    }

    function setThumb(canvas, thumb) {
      canvas.querySelector("img.thumb")?.remove();
      if (!thumb) return;
      const img = document.createElement("img");
      img.className = "thumb";
      img.src = thumb;
      canvas.prepend(img);
    }

    function hide() {
      if (!panel) return;
      panel.host.remove();
      panel = null;
    }

    function show({ tabs, index, zoom, aspect }) {
      hide();
      const host = document.createElement("div");
      const root = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = CSS;
      const box = document.createElement("div");
      box.className = "panel";
      // Counter page zoom so the panel always has the same size, like browser UI.
      box.style.zoom = String(1 / (zoom || 1));

      const viewport = window.innerWidth * (zoom || 1);
      const width = Math.max(90, Math.ceil((viewport * 0.85) / 7) - 20);
      const height = Math.round(width * Math.min(Math.max(aspect || 0.625, 0.4), 1));

      const previews = new Map();
      let mouseMoved = false;
      tabs.forEach((tab, i) => {
        const preview = document.createElement("div");
        preview.className = "preview";
        const canvas = document.createElement("div");
        canvas.className = "canvas";
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        setThumb(canvas, tab.thumb);
        canvas.append(favicon(tab));
        const label = document.createElement("div");
        label.className = "label";
        label.style.maxWidth = `${width}px`;
        label.textContent = tab.title;
        preview.title = tab.title;
        preview.append(canvas, label);
        preview.addEventListener("mousemove", () => {
          if (!mouseMoved) return void (mouseMoved = true);
          if (!preview.classList.contains("selected")) browser.runtime.sendMessage({ type: "select", index: i });
        });
        preview.addEventListener("click", (e) => {
          swallow(e);
          engaged = false;
          browser.runtime.sendMessage({ type: "commit", index: i });
        });
        previews.set(tab.id, { preview, canvas });
        box.append(preview);
      });
      // keep focus (and the key events) where they are
      box.addEventListener("mousedown", swallow);

      root.append(style, box);
      host.setAttribute("popover", "manual");
      host.style.cssText =
        "all: initial !important; position: fixed !important; inset: 0 !important; margin: 0 !important;" +
        "width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important;" +
        "border: 0 !important; padding: 0 !important; background: transparent !important; overflow: visible !important;" +
        "z-index: 2147483647 !important; pointer-events: none !important; display: block !important;";
      box.style.pointerEvents = "auto";
      (document.body || document.documentElement).append(host);
      try {
        host.showPopover(); // top layer: above fullscreen elements and modal dialogs
      } catch {}

      panel = { host, previews, tabs };
      select(index);
    }

    function select(index) {
      if (!panel) return;
      panel.tabs.forEach((tab, i) => panel.previews.get(tab.id).preview.classList.toggle("selected", i === index));
    }

    browser.runtime.onMessage.addListener((message) => {
      switch (message?.type) {
        case "panel-show":
          return show(message);
        case "panel-select":
          return select(message.index);
        case "panel-thumb": {
          const entry = panel?.previews.get(message.id);
          if (entry) setThumb(entry.canvas, message.thumb);
          return;
        }
        case "panel-hide":
          return hide();
      }
    });

    document.addEventListener("visibilitychange", () => document.hidden && hide());
    window.addEventListener("pagehide", hide);
  }
}
