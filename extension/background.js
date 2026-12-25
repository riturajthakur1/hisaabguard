const DEFAULT_APP_BASE = "https://hisaabguard.vercel.app";

let activeCallWindowId = null;

function sanitizeBaseUrl(raw) {
  if (typeof raw !== "string") return DEFAULT_APP_BASE;
  const trimmed = raw.trim().replace(/\/$/, "");
  if (trimmed === "http://localhost:3000" || trimmed === DEFAULT_APP_BASE) {
    return trimmed;
  }
  return DEFAULT_APP_BASE;
}

async function openFloatingCallWindow(targetUrl) {
  const winWidth = 420;
  const winHeight = 780;

  let left = 960;
  let top = 60;
  try {
    const current = await chrome.windows.getLastFocused();
    if (
      current &&
      typeof current.left === "number" &&
      typeof current.width === "number" &&
      typeof current.top === "number"
    ) {
      left = Math.max(20, current.left + current.width - winWidth - 24);
      top = Math.max(20, current.top + 48);
    }
  } catch {
    // Use fallback coordinates.
  }

  // Reuse existing floating phone window if still open
  if (activeCallWindowId !== null) {
    try {
      const existing = await chrome.windows.get(activeCallWindowId, { populate: true });
      const firstTab = existing?.tabs?.[0];
      if (firstTab?.id) {
        await chrome.tabs.update(firstTab.id, { url: targetUrl, active: true });
        await chrome.windows.update(activeCallWindowId, { focused: true });
        return;
      }
    } catch {
      activeCallWindowId = null;
    }
  }

  const created = await chrome.windows.create({
    url: targetUrl,
    type: "popup",
    width: winWidth,
    height: winHeight,
    left,
    top,
    focused: true,
  });
  activeCallWindowId = created?.id ?? null;
}

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === activeCallWindowId) {
    activeCallWindowId = null;
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;

  if (msg.type === "OPEN_PAKKALOON_CALL") {
    (async () => {
      const stored = await chrome.storage.sync.get({
        appBaseUrl: DEFAULT_APP_BASE,
        persona: "strict_dad",
        language: "hi-IN",
      });
      const base = sanitizeBaseUrl(stored.appBaseUrl);
      const params = new URLSearchParams();
      params.set("persona", msg.persona || stored.persona || "strict_dad");
      params.set("language", msg.language || stored.language || "hi-IN");

      if (msg.itemName) params.set("item", String(msg.itemName).slice(0, 120));
      if (Number(msg.amountInr) > 0) {
        params.set("amount", String(Math.round(Number(msg.amountInr))));
      }
      if (msg.category) params.set("category", String(msg.category));
      if (msg.trapContext) params.set("trap", String(msg.trapContext).slice(0, 500));

      const targetUrl = `${base}/?${params.toString()}`;
      await openFloatingCallWindow(targetUrl);
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg.type === "OPEN_PAKKALOON_PAGE") {
    (async () => {
      const stored = await chrome.storage.sync.get({ appBaseUrl: DEFAULT_APP_BASE });
      const base = sanitizeBaseUrl(stored.appBaseUrl);
      const path = typeof msg.path === "string" && msg.path.startsWith("/") ? msg.path : "/";
      await openFloatingCallWindow(`${base}${path}`);
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  return false;
});
