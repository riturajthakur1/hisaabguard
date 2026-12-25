/**
 * PakkaLoon — "Papa Peeks" Shadow DOM widget + Option 1 Buy Now intercept nudge.
 * Isolated inside Shadow DOM so shopping site CSS never leaks in or out.
 */
(() => {
  const HOST_ID = "pakkaloon-peek-host";
  const BUY_INTENT_RE =
    /^(buy now|proceed to buy|proceed to checkout|place order|pay now|continue to checkout)$/i;

  const PERSONAS = {
    strict_dad: {
      shortLabel: "Papa",
      avatar: "assets/dad-idle.jpg",
      accent: "#293A18",
      ring: "#C1CCF5",
      peekLine: (amt) =>
        amt > 0 ? `₹${amt}? Lene se pehle baat kar le?` : "Lene se pehle Papa se baat kar le?",
      nudgeLine: (amt) =>
        amt > 0
          ? `Ruk! ₹${amt} kharch karne se pehle Papa se baat kar!`
          : "Ruk! Payment karne se pehle Papa se baat kar!",
      cta: "Baat Karo (Papa)",
    },
    caring_mom: {
      shortLabel: "Mummy",
      avatar: "assets/mom-idle.jpg",
      accent: "#B1205F",
      ring: "#F1C5AA",
      peekLine: (amt) =>
        amt > 0
          ? `Beta ₹${amt} ki zaroorat hai sach mein? Pehle baat kar le!`
          : "Beta sach mein zaroorat hai? Pehle Mummy se baat kar le!",
      nudgeLine: (amt) =>
        amt > 0
          ? `Ruk beta, ₹${amt} dene se pehle Mummy se baat kar!`
          : "Ruk beta, pay karne se pehle Mummy se baat kar!",
      cta: "Baat Karo (Mummy)",
    },
    baniya_uncle: {
      shortLabel: "Uncle ji",
      avatar: "assets/uncle-idle.jpg",
      accent: "#9E5F0A",
      ring: "#FEBF2B",
      peekLine: (amt) =>
        amt > 0
          ? `₹${amt}?! Hidden charge ya EMI trap toh nahi? Pehle hisaab laga!`
          : "Hidden charge ya EMI trap toh nahi? Pehle hisaab laga!",
      nudgeLine: (amt) =>
        amt > 0
          ? `Ruk! ₹${amt} nikalne se pehle Uncle ji se hisaab lagwa le!`
          : "Ruk! Pay karne se pehle Uncle ji se hisaab lagwa le!",
      cta: "Baat Karo (Uncle ji)",
    },
  };

  const DEFAULT_APP_BASE = "https://hisaabguard.vercel.app";

  let prefs = {
    enabled: true,
    persona: "strict_dad",
    language: "hi-IN",
    appBaseUrl: DEFAULT_APP_BASE,
  };
  let currentProduct = null;
  let lastUrl = "";
  let hostEl = null;
  let shadowRoot = null;
  let pendingBuyElement = null;
  let isNudgeMode = false;
  let isCallOpen = false;
  let replayingClick = false;
  const dismissedUrls = new Set();
  const bypassedUrls = new Set();

  function sanitizeBaseUrl(raw) {
    if (typeof raw !== "string") return DEFAULT_APP_BASE;
    const trimmed = raw.trim().replace(/\/$/, "");
    if (trimmed === "http://localhost:3000" || trimmed === DEFAULT_APP_BASE) {
      return trimmed;
    }
    return DEFAULT_APP_BASE;
  }

  function buildCallUrl(pKey) {
    const base = sanitizeBaseUrl(prefs.appBaseUrl);
    const params = new URLSearchParams();
    params.set("persona", pKey);
    params.set("language", prefs.language || "hi-IN");
    if (currentProduct?.itemName) {
      params.set("item", String(currentProduct.itemName).slice(0, 120));
    }
    if (Number(currentProduct?.amountInr) > 0) {
      params.set("amount", String(Math.round(Number(currentProduct.amountInr))));
    }
    if (currentProduct?.category) {
      params.set("category", String(currentProduct.category));
    }
    if (currentProduct?.trapContext) {
      params.set("trap", String(currentProduct.trapContext).slice(0, 500));
    }
    return `${base}/?${params.toString()}`;
  }

  function formatInr(n) {
    if (!n || n <= 0) return "";
    return n.toLocaleString("en-IN");
  }

  function removeWidget() {
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadowRoot = null;
    }
  }

  function ensureHost() {
    if (hostEl && document.body?.contains(hostEl)) return shadowRoot;
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      "all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483646;pointer-events:auto;";
    shadowRoot = hostEl.attachShadow({ mode: "open" });
    document.body.appendChild(hostEl);
    return shadowRoot;
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderInPageCall(pKey) {
    const root = ensureHost();
    if (!root || !currentProduct) return;
    isCallOpen = true;
    const meta = PERSONAS[pKey] || PERSONAS.strict_dad;
    const logoUrl = chrome.runtime.getURL("assets/pakkaloon-logo.jpg");
    const callUrl = buildCallUrl(pKey);

    root.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "DM Sans", "Segoe UI", sans-serif; }
        .pk-frame-wrap {
          width: min(382px, calc(100vw - 24px));
          height: min(660px, calc(100vh - 36px));
          background: #FFFFFF;
          border-radius: 26px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 24px 60px -12px rgba(24,24,27,0.34), 0 4px 16px rgba(24,24,27,0.12), 0 0 0 1px #E6E3DC;
          animation: pk-expand 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes pk-expand {
          from { opacity: 0; transform: translateY(20px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .pk-frame-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 12px;
          background: #FFFFFF;
          border-bottom: 1px solid #E6E3DC;
          flex-shrink: 0;
        }
        .pk-frame-title {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #18181B;
        }
        .pk-frame-title img { width: 16px; height: 16px; object-fit: contain; border-radius: 4px; }
        .pk-dot { width: 7px; height: 7px; border-radius: 999px; background: #C11317; }
        .pk-frame-actions { display: inline-flex; align-items: center; gap: 5px; }
        .pk-icon-btn {
          width: 26px;
          height: 26px;
          border-radius: 999px;
          border: none;
          background: #F6F5F2;
          color: #5E5A54;
          font-size: 14px;
          line-height: 1;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .pk-icon-btn:hover { background: #E6E3DC; color: #18181B; }
        .pk-iframe {
          flex: 1;
          width: 100%;
          border: none;
          background: #FFFFFF;
        }
      </style>
      <div class="pk-frame-wrap">
        <div class="pk-frame-bar">
          <span class="pk-frame-title">
            <img src="${logoUrl}" alt="PakkaLoon" />
            <span>pakkaloon · ${escapeHtml(meta.shortLabel)}</span>
            <span class="pk-dot"></span>
          </span>
          <span class="pk-frame-actions">
            <button class="pk-icon-btn" data-action="minimize" title="Minimize" aria-label="Minimize">&minus;</button>
            <button class="pk-icon-btn" data-action="popout" title="Open in floating window" aria-label="Pop out">&#8599;</button>
            <button class="pk-icon-btn" data-action="close-call" title="Close" aria-label="Close">&times;</button>
          </span>
        </div>
        <iframe
          class="pk-iframe"
          src="${escapeHtml(callUrl)}"
          allow="microphone; autoplay; clipboard-write"
          title="PakkaLoon Voice Court"
        ></iframe>
      </div>
    `;

    root.querySelector('[data-action="minimize"]')?.addEventListener("click", () => {
      isCallOpen = false;
      renderWidget({ nudge: false });
    });

    root.querySelector('[data-action="popout"]')?.addEventListener("click", () => {
      chrome.runtime.sendMessage({
        type: "OPEN_PAKKALOON_CALL",
        persona: pKey,
        language: prefs.language,
        itemName: currentProduct.itemName,
        amountInr: currentProduct.amountInr,
        category: currentProduct.category,
        trapContext: currentProduct.trapContext,
      });
    });

    root.querySelector('[data-action="close-call"]')?.addEventListener("click", () => {
      isCallOpen = false;
      dismissedUrls.add(location.href);
      removeWidget();
    });
  }

  function renderWidget(opts = {}) {
    if (!prefs.enabled || !currentProduct) {
      isCallOpen = false;
      removeWidget();
      return;
    }
    if (isCallOpen && !opts.nudge) {
      return;
    }
    isNudgeMode = Boolean(opts.nudge);
    if (!isNudgeMode && dismissedUrls.has(location.href)) {
      removeWidget();
      return;
    }

    const root = ensureHost();
    if (!root) return;

    const pKey = PERSONAS[prefs.persona] ? prefs.persona : "strict_dad";
    const meta = PERSONAS[pKey];
    const amtFormatted = formatInr(currentProduct.amountInr);
    const headline = isNudgeMode ? meta.nudgeLine(amtFormatted) : meta.peekLine(amtFormatted);
    const avatarUrl = chrome.runtime.getURL(meta.avatar);
    const logoUrl = chrome.runtime.getURL("assets/pakkaloon-logo.jpg");

    const switcherHtml = Object.entries(PERSONAS)
      .map(([key, val]) => {
        const active = key === pKey;
        const imgUrl = chrome.runtime.getURL(val.avatar);
        return `
          <button class="pk-chip ${active ? "active" : ""}" data-persona="${key}" title="Switch to ${val.shortLabel}">
            <img src="${imgUrl}" alt="${val.shortLabel}" />
            <span>${val.shortLabel}</span>
          </button>
        `;
      })
      .join("");

    root.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "DM Sans", "Segoe UI", sans-serif; }
        .pk-wrap {
          position: relative;
          width: 312px;
          padding-top: 26px;
          animation: pk-slide-up 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .pk-wrap.pk-nudge {
          animation: pk-shake 0.44s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
        }
        @keyframes pk-slide-up {
          from { opacity: 0; transform: translateY(28px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pk-shake {
          0% { transform: translateY(0) translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(3px); }
          100% { transform: translateX(0); }
        }
        .pk-arch {
          position: absolute;
          top: 0;
          left: 16px;
          width: 62px;
          height: 62px;
          border-radius: 50% 50% 26% 26% / 44% 44% 24% 24%;
          overflow: hidden;
          background: #fff;
          border: 2.5px solid #fff;
          box-shadow: 0 10px 24px -8px rgba(24,24,27,0.3), 0 0 0 2px ${meta.ring};
          z-index: 2;
        }
        .pk-arch img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
        .pk-card {
          background: #FFFFFF;
          color: #18181B;
          border-radius: 22px;
          padding: 14px 14px 12px 14px;
          box-shadow: 0 18px 44px -14px rgba(24,24,27,0.28), 0 2px 10px rgba(24,24,27,0.08), 0 0 0 1px ${isNudgeMode ? "#C11317" : "#E6E3DC"};
        }
        .pk-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-left: 72px;
          margin-bottom: 8px;
          min-height: 22px;
        }
        .pk-brand {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: -0.01em;
          color: #18181B;
        }
        .pk-brand img { width: 16px; height: 16px; object-fit: contain; border-radius: 4px; }
        .pk-close {
          width: 24px;
          height: 24px;
          border-radius: 999px;
          border: none;
          background: #F6F5F2;
          color: #5E5A54;
          font-size: 15px;
          line-height: 1;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .pk-close:hover { background: #E6E3DC; color: #18181B; }
        .pk-headline {
          font-family: Georgia, "Times New Roman", serif;
          font-size: 16.5px;
          font-weight: 600;
          line-height: 1.28;
          color: #18181B;
          margin: 2px 0 6px 0;
        }
        .pk-item {
          font-size: 11.5px;
          color: #5E5A54;
          line-height: 1.35;
          margin: 0 0 8px 0;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .pk-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: #FFF4D6;
          color: #7A4A05;
          border: 1px solid #FEBF2B;
          border-radius: 999px;
          padding: 3px 9px;
          font-size: 10.5px;
          font-weight: 600;
          margin-bottom: 10px;
        }
        .pk-switch {
          display: flex;
          gap: 5px;
          margin-bottom: 10px;
        }
        .pk-chip {
          flex: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          padding: 4px 6px;
          border-radius: 999px;
          border: 1px solid #E6E3DC;
          background: #F6F5F2;
          color: #5E5A54;
          font-size: 10.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.16s ease;
        }
        .pk-chip img { width: 16px; height: 16px; border-radius: 50%; object-fit: cover; object-position: top; }
        .pk-chip.active {
          background: #FFFFFF;
          color: #18181B;
          border-color: #18181B;
          box-shadow: 0 2px 6px rgba(24,24,27,0.08);
        }
        .pk-cta {
          width: 100%;
          border: none;
          border-radius: 999px;
          padding: 10px 14px;
          font-size: 13px;
          font-weight: 700;
          color: #FFFFFF;
          background: ${meta.accent};
          cursor: pointer;
          box-shadow: 0 8px 18px -8px rgba(24,24,27,0.45);
          transition: transform 0.15s ease, filter 0.15s ease;
        }
        .pk-cta:hover { filter: brightness(0.92); transform: translateY(-1px); }
        .pk-cta:active { transform: scale(0.98); }
        .pk-bypass {
          width: 100%;
          margin-top: 7px;
          border: none;
          background: transparent;
          color: #5E5A54;
          font-size: 11px;
          font-weight: 500;
          text-decoration: underline;
          cursor: pointer;
          padding: 3px;
        }
        .pk-bypass:hover { color: #18181B; }
      </style>
      <div class="pk-wrap ${isNudgeMode ? "pk-nudge" : ""}">
        <div class="pk-arch">
          <img src="${avatarUrl}" alt="${escapeHtml(meta.shortLabel)}" />
        </div>
        <div class="pk-card">
          <div class="pk-top">
            <span class="pk-brand">
              <img src="${logoUrl}" alt="PakkaLoon" />
              pakkaloon
            </span>
            <button class="pk-close" data-action="close" aria-label="Dismiss">&times;</button>
          </div>
          <p class="pk-headline">${escapeHtml(headline)}</p>
          <p class="pk-item">
            ${escapeHtml(currentProduct.itemName)}${amtFormatted ? ` · <strong>₹${amtFormatted}</strong>` : ""}
          </p>
          ${
            currentProduct.hasTrapAlert
              ? `<div class="pk-badge">⚠ Hidden fee / EMI urgency spotted</div>`
              : ""
          }
          <div class="pk-switch">${switcherHtml}</div>
          <button class="pk-cta" data-action="call">📞 ${escapeHtml(meta.cta)}</button>
          ${
            isNudgeMode
              ? `<button class="pk-bypass" data-action="ignore">Ignore &amp; buy anyway</button>`
              : ""
          }
        </div>
      </div>
    `;

    root.querySelector('[data-action="close"]')?.addEventListener("click", () => {
      dismissedUrls.add(location.href);
      pendingBuyElement = null;
      removeWidget();
    });

    root.querySelector('[data-action="call"]')?.addEventListener("click", () => {
      renderInPageCall(pKey);
    });

    root.querySelector('[data-action="ignore"]')?.addEventListener("click", () => {
      bypassedUrls.add(location.href);
      dismissedUrls.add(location.href);
      const target = pendingBuyElement;
      pendingBuyElement = null;
      removeWidget();
      if (target && typeof target.click === "function") {
        replayingClick = true;
        try {
          target.click();
        } finally {
          window.setTimeout(() => {
            replayingClick = false;
          }, 400);
        }
      }
    });

    root.querySelectorAll("[data-persona]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextPersona = btn.getAttribute("data-persona");
        if (!nextPersona || !PERSONAS[nextPersona]) return;
        prefs.persona = nextPersona;
        chrome.storage.sync.set({ persona: nextPersona });
        renderWidget({ nudge: isNudgeMode });
      });
    });
  }

  function runScrape() {
    if (!prefs.enabled || typeof window.__pakkaloonScrape !== "function") {
      removeWidget();
      return;
    }
    const scraped = window.__pakkaloonScrape();
    if (!scraped) {
      currentProduct = null;
      removeWidget();
      return;
    }
    currentProduct = scraped;
    renderWidget({ nudge: false });
  }

  function isBuyIntentTarget(el) {
    if (!el || !(el instanceof Element)) return null;
    if (hostEl && (el === hostEl || hostEl.contains(el))) return null;

    // Amazon India renders #buy-now-button <input> alongside a visible span#submit.buy-now-announce
    const amazonBuy = el.closest('#buy-now-button, #submit\\.buy-now, #submit\\.buy-now-announce, input[name="proceedToRetailCheckout"]');
    if (amazonBuy) return amazonBuy;

    const candidate = el.closest(
      'button, a, input[type="submit"], [role="button"]',
    );
    if (candidate) {
      const text = (
        candidate.textContent ||
        candidate.getAttribute("value") ||
        candidate.getAttribute("aria-label") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();
      if (text && BUY_INTENT_RE.test(text)) {
        return candidate;
      }
    }

    // Flipkart's redesigned UI uses plain <div> elements for "Buy now"
    const directText = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (directText && BUY_INTENT_RE.test(directText)) {
      return el;
    }
    const parent = el.parentElement;
    if (parent && parent.children.length <= 2) {
      const parentText = (parent.textContent || "").replace(/\s+/g, " ").trim();
      if (parentText && BUY_INTENT_RE.test(parentText)) {
        return parent;
      }
    }
    return null;
  }

  // Option 1: First-click Buy Now / Proceed to Checkout nudge (always bypassable in 1 click)
  document.addEventListener(
    "click",
    (e) => {
      if (replayingClick || !prefs.enabled) return;
      if (bypassedUrls.has(location.href)) return;
      const buyBtn = isBuyIntentTarget(e.target);
      if (!buyBtn) return;

      if (!currentProduct && typeof window.__pakkaloonScrape === "function") {
        currentProduct = window.__pakkaloonScrape();
      }
      if (!currentProduct) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      pendingBuyElement = buyBtn;
      dismissedUrls.delete(location.href);
      renderWidget({ nudge: true });
    },
    true,
  );

  // Sync live changes from toolbar popup
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.enabled) prefs.enabled = Boolean(changes.enabled.newValue);
    if (changes.persona) prefs.persona = changes.persona.newValue || "strict_dad";
    if (changes.language) prefs.language = changes.language.newValue || "hi-IN";
    if (changes.appBaseUrl) prefs.appBaseUrl = changes.appBaseUrl.newValue || DEFAULT_APP_BASE;
    if (!prefs.enabled) {
      removeWidget();
    } else {
      runScrape();
    }
  });

  // Initial load + SPA navigation watcher
  chrome.storage.sync.get(prefs, (stored) => {
    prefs = { ...prefs, ...stored };
    lastUrl = location.href;
    window.setTimeout(runScrape, 1200);

    window.setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        pendingBuyElement = null;
        isNudgeMode = false;
        isCallOpen = false;
        window.setTimeout(runScrape, 1000);
      }
    }, 1500);
  });
})();
