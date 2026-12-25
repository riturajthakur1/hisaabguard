/**
 * PakkaLoon — "Papa Peeks" smooth Shadow DOM widget + Option 1 Buy Now intercept nudge.
 * - Zero-flicker in-place persona switching (no innerHTML wipe!)
 * - Preserves live call <iframe> across minimize/resume (0 ms reload!)
 * - Loading shimmer until iframe hydrates
 * - Draggable call header so you can move it out of the way anytime
 * - Respects prefers-reduced-motion
 */
(() => {
  const HOST_ID = "pakkaloon-peek-host";
  const DEFAULT_APP_BASE = "https://hisaabguard.vercel.app";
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
  let hasLiveCall = false;
  let activeIframeUrl = "";
  let replayingClick = false;
  let customOffset = null; // { right, bottom } when dragged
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

  function formatInr(n) {
    if (!n || n <= 0) return "";
    return n.toLocaleString("en-IN");
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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
    if (currentProduct?.hasTrapAlert && currentProduct?.trapContext) {
      params.set("trap", String(currentProduct.trapContext).slice(0, 500));
    }
    return `${base}/?${params.toString()}`;
  }

  function applyPosition() {
    if (!hostEl) return;
    if (customOffset) {
      hostEl.style.right = `${customOffset.right}px`;
      hostEl.style.bottom = `${customOffset.bottom}px`;
    } else {
      hostEl.style.right = "20px";
      hostEl.style.bottom = "20px";
    }
  }

  function ensureShell() {
    if (hostEl && document.body?.contains(hostEl) && shadowRoot) return shadowRoot;

    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      "all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483646;pointer-events:auto;transition:right 0.2s cubic-bezier(0.22,1,0.36,1),bottom 0.2s cubic-bezier(0.22,1,0.36,1);";
    applyPosition();

    shadowRoot = hostEl.attachShadow({ mode: "open" });
    const logoUrl = chrome.runtime.getURL("assets/pakkaloon-logo.jpg");

    const switcherHtml = Object.entries(PERSONAS)
      .map(([key, val]) => {
        const imgUrl = chrome.runtime.getURL(val.avatar);
        return `
          <button class="pk-chip" data-persona="${key}" title="Switch to ${val.shortLabel}">
            <img src="${imgUrl}" alt="${val.shortLabel}" />
            <span>${val.shortLabel}</span>
          </button>
        `;
      })
      .join("");

    shadowRoot.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "DM Sans", "Segoe UI", sans-serif; }
        :host { --pk-accent: #293A18; --pk-ring: #C1CCF5; }

        .pk-stage {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
        }

        /* ---------------- PEEK BUBBLE ---------------- */
        .pk-wrap {
          position: relative;
          width: 316px;
          padding-top: 26px;
          transform-origin: bottom right;
          transition: opacity 0.26s cubic-bezier(0.22,1,0.36,1), transform 0.34s cubic-bezier(0.22,1,0.36,1);
        }
        .pk-wrap.pk-hidden {
          opacity: 0;
          transform: translateY(18px) scale(0.92);
          pointer-events: none;
          position: absolute;
          bottom: 0;
          right: 0;
        }
        .pk-wrap.pk-enter {
          animation: pk-slide-up 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .pk-wrap.pk-nudge {
          animation: pk-shake 0.44s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
        }
        @keyframes pk-slide-up {
          from { opacity: 0; transform: translateY(28px) scale(0.94); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pk-shake {
          0% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(3px); }
          100% { transform: translateX(0); }
        }
        @keyframes pk-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3px); }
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
          box-shadow: 0 10px 24px -8px rgba(24,24,27,0.3), 0 0 0 2px var(--pk-ring);
          z-index: 2;
          transition: box-shadow 0.28s ease;
          animation: pk-float 4.2s ease-in-out infinite;
        }
        .pk-arch img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: top;
          display: block;
          transition: opacity 0.22s ease;
        }
        .pk-card {
          background: rgba(255, 255, 255, 0.96);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          color: #18181B;
          border-radius: 24px;
          padding: 14px 14px 12px 14px;
          box-shadow: 0 20px 48px -16px rgba(24,24,27,0.28), 0 3px 12px rgba(24,24,27,0.08), 0 0 0 1px #E6E3DC;
          transition: box-shadow 0.25s ease;
        }
        .pk-wrap.pk-nudge-ring .pk-card {
          box-shadow: 0 20px 48px -16px rgba(193,19,23,0.26), 0 3px 12px rgba(24,24,27,0.08), 0 0 0 1.5px #C11317;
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
          transition: background 0.16s ease, color 0.16s ease, transform 0.15s ease;
        }
        .pk-close:hover { background: #E6E3DC; color: #18181B; }
        .pk-close:active { transform: scale(0.92); }
        .pk-headline {
          font-family: Georgia, "Times New Roman", serif;
          font-size: 16.5px;
          font-weight: 600;
          line-height: 1.28;
          color: #18181B;
          margin: 2px 0 6px 0;
          transition: opacity 0.2s ease;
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
          display: none;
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
        .pk-badge.visible { display: inline-flex; }
        .pk-live-pill {
          display: none;
          align-items: center;
          gap: 5px;
          background: #EDF4E6;
          color: #293A18;
          border-radius: 999px;
          padding: 3px 9px;
          font-size: 10.5px;
          font-weight: 700;
          margin-bottom: 9px;
        }
        .pk-live-pill.visible { display: inline-flex; }
        .pk-live-dot {
          width: 6px;
          height: 6px;
          border-radius: 999px;
          background: #293A18;
          animation: pk-pulse 1.4s ease-in-out infinite;
        }
        @keyframes pk-pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.45; transform: scale(0.8); }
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
          transition: all 0.2s cubic-bezier(0.22,1,0.36,1);
        }
        .pk-chip img { width: 16px; height: 16px; border-radius: 50%; object-fit: cover; object-position: top; }
        .pk-chip.active {
          background: #FFFFFF;
          color: #18181B;
          border-color: #18181B;
          box-shadow: 0 2px 8px rgba(24,24,27,0.1);
          transform: translateY(-1px);
        }
        .pk-cta {
          width: 100%;
          border: none;
          border-radius: 999px;
          padding: 10.5px 14px;
          font-size: 13px;
          font-weight: 700;
          color: #FFFFFF;
          background: var(--pk-accent);
          cursor: pointer;
          box-shadow: 0 8px 20px -8px rgba(24,24,27,0.45);
          transition: background 0.25s ease, transform 0.16s cubic-bezier(0.22,1,0.36,1), filter 0.16s ease;
        }
        .pk-cta:hover { filter: brightness(0.92); transform: translateY(-1px); }
        .pk-cta:active { transform: scale(0.97); }
        .pk-bypass {
          display: none;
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
          transition: color 0.15s ease;
        }
        .pk-bypass.visible { display: block; }
        .pk-bypass:hover { color: #18181B; }

        /* ---------------- INLINE LIVE CALL FRAME ---------------- */
        .pk-frame-wrap {
          width: min(382px, calc(100vw - 24px));
          height: min(656px, calc(100vh - 36px));
          background: #FFFFFF;
          border-radius: 28px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 26px 64px -14px rgba(24,24,27,0.34), 0 4px 16px rgba(24,24,27,0.12), 0 0 0 1px #E6E3DC;
          transform-origin: bottom right;
          transition: opacity 0.28s cubic-bezier(0.22,1,0.36,1), transform 0.36s cubic-bezier(0.22,1,0.36,1);
        }
        .pk-frame-wrap.pk-hidden {
          opacity: 0;
          transform: translateY(20px) scale(0.9);
          pointer-events: none;
          position: absolute;
          bottom: 0;
          right: 0;
          width: 0;
          height: 0;
          overflow: hidden;
        }
        .pk-frame-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 12px;
          background: #FFFFFF;
          border-bottom: 1px solid #E6E3DC;
          flex-shrink: 0;
          cursor: grab;
          user-select: none;
        }
        .pk-frame-bar:active { cursor: grabbing; }
        .pk-frame-title {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #18181B;
        }
        .pk-frame-title img { width: 16px; height: 16px; object-fit: contain; border-radius: 4px; }
        .pk-dot {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: #C11317;
          animation: pk-pulse 1.6s ease-in-out infinite;
        }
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
          transition: background 0.15s ease, color 0.15s ease, transform 0.15s ease;
        }
        .pk-icon-btn:hover { background: #E6E3DC; color: #18181B; }
        .pk-icon-btn:active { transform: scale(0.92); }
        .pk-frame-body {
          position: relative;
          flex: 1;
          width: 100%;
          background: #FFFFFF;
        }
        .pk-loader {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          background: #FFFFFF;
          color: #5E5A54;
          font-size: 12px;
          font-weight: 500;
          transition: opacity 0.28s ease;
          pointer-events: none;
        }
        .pk-loader.done { opacity: 0; }
        .pk-spinner {
          width: 26px;
          height: 26px;
          border-radius: 999px;
          border: 2.5px solid #E6E3DC;
          border-top-color: #293A18;
          animation: pk-spin 0.8s linear infinite;
        }
        @keyframes pk-spin { to { transform: rotate(360deg); } }
        .pk-iframe {
          position: relative;
          width: 100%;
          height: 100%;
          border: none;
          background: transparent;
          opacity: 0;
          transition: opacity 0.3s ease;
        }
        .pk-iframe.ready { opacity: 1; }

        @media (prefers-reduced-motion: reduce) {
          .pk-wrap, .pk-arch, .pk-frame-wrap, .pk-live-dot, .pk-dot, .pk-spinner {
            animation: none !important;
            transition: none !important;
          }
        }
      </style>

      <div class="pk-stage">
        <!-- PEEK BUBBLE -->
        <div class="pk-wrap pk-hidden" data-el="peek">
          <div class="pk-arch">
            <img data-el="avatar" alt="" />
          </div>
          <div class="pk-card">
            <div class="pk-top">
              <span class="pk-brand">
                <img src="${logoUrl}" alt="PakkaLu" />
                pakkalu
              </span>
              <button class="pk-close" data-action="close" aria-label="Dismiss">&times;</button>
            </div>
            <div class="pk-live-pill" data-el="live-pill">
              <span class="pk-live-dot"></span>
              <span>Call active — tap to resume</span>
            </div>
            <p class="pk-headline" data-el="headline"></p>
            <p class="pk-item" data-el="item"></p>
            <div class="pk-badge" data-el="badge">⚠ Hidden fee / EMI urgency spotted</div>
            <div class="pk-switch">${switcherHtml}</div>
            <button class="pk-cta" data-action="call"></button>
            <button class="pk-bypass" data-action="ignore">Ignore &amp; buy anyway</button>
          </div>
        </div>

        <!-- INLINE LIVE CALL FRAME (kept mounted across minimize!) -->
        <div class="pk-frame-wrap pk-hidden" data-el="frame">
          <div class="pk-frame-bar" data-el="drag-bar" title="Drag to move">
            <span class="pk-frame-title">
              <img src="${logoUrl}" alt="PakkaLu" />
              <span data-el="frame-label">pakkalu · Papa</span>
              <span class="pk-dot"></span>
            </span>
            <span class="pk-frame-actions">
              <button class="pk-icon-btn" data-action="minimize" title="Minimize (keeps call live)" aria-label="Minimize">&minus;</button>
              <button class="pk-icon-btn" data-action="popout" title="Open in floating window" aria-label="Pop out">&#8599;</button>
              <button class="pk-icon-btn" data-action="close-call" title="End &amp; close" aria-label="Close">&times;</button>
            </span>
          </div>
          <div class="pk-frame-body">
            <div class="pk-loader" data-el="loader">
              <div class="pk-spinner"></div>
              <span data-el="loader-text">Connecting to Papa…</span>
            </div>
            <iframe
              class="pk-iframe"
              data-el="iframe"
              allow="microphone *; autoplay *; clipboard-write *"
              title="PakkaLu Voice Court"
            ></iframe>
          </div>
        </div>
      </div>
    `;

    // Wire events ONCE (zero re-binding flicker!)
    shadowRoot.querySelector('[data-action="close"]').addEventListener("click", () => {
      dismissedUrls.add(location.href);
      pendingBuyElement = null;
      isCallOpen = false;
      hasLiveCall = false;
      activeIframeUrl = "";
      shadowRoot.querySelector('[data-el="iframe"]').removeAttribute("src");
      removeWidget();
    });

    shadowRoot.querySelector('[data-action="call"]').addEventListener("click", () => {
      openInPageCall();
    });

    shadowRoot.querySelector('[data-action="ignore"]').addEventListener("click", () => {
      bypassedUrls.add(location.href);
      dismissedUrls.add(location.href);
      const target = pendingBuyElement;
      pendingBuyElement = null;
      isCallOpen = false;
      hasLiveCall = false;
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

    shadowRoot.querySelectorAll("[data-persona]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextPersona = btn.getAttribute("data-persona");
        if (!nextPersona || !PERSONAS[nextPersona]) return;
        prefs.persona = nextPersona;
        chrome.storage.sync.set({ persona: nextPersona });
        updatePeekContent();
      });
    });

    shadowRoot.querySelector('[data-action="minimize"]').addEventListener("click", () => {
      isCallOpen = false;
      syncVisibility();
    });

    shadowRoot.querySelector('[data-action="popout"]').addEventListener("click", () => {
      const pKey = PERSONAS[prefs.persona] ? prefs.persona : "strict_dad";
      chrome.runtime.sendMessage({
        type: "OPEN_PAKKALOON_CALL",
        persona: pKey,
        language: prefs.language,
        itemName: currentProduct?.itemName,
        amountInr: currentProduct?.amountInr,
        category: currentProduct?.category,
        trapContext: currentProduct?.trapContext,
      });
    });

    shadowRoot.querySelector('[data-action="close-call"]').addEventListener("click", () => {
      isCallOpen = false;
      hasLiveCall = false;
      activeIframeUrl = "";
      const iframe = shadowRoot.querySelector('[data-el="iframe"]');
      iframe.classList.remove("ready");
      iframe.removeAttribute("src");
      dismissedUrls.add(location.href);
      removeWidget();
    });

    const iframe = shadowRoot.querySelector('[data-el="iframe"]');
    iframe.addEventListener("load", () => {
      if (iframe.getAttribute("src")) {
        iframe.classList.add("ready");
        shadowRoot?.querySelector('[data-el="loader"]')?.classList.add("done");
      }
    });

    // Smooth dragging by top call bar
    const dragBar = shadowRoot.querySelector('[data-el="drag-bar"]');
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origRight = 20;
    let origBottom = 20;

    dragBar.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      origRight = customOffset?.right ?? 20;
      origBottom = customOffset?.bottom ?? 20;
      hostEl.style.transition = "none";
      dragBar.setPointerCapture?.(e.pointerId);
    });

    window.addEventListener("pointermove", (e) => {
      if (!dragging || !hostEl) return;
      const dx = startX - e.clientX;
      const dy = startY - e.clientY;
      customOffset = {
        right: Math.max(8, Math.min(window.innerWidth - 180, origRight + dx)),
        bottom: Math.max(8, Math.min(window.innerHeight - 120, origBottom + dy)),
      };
      hostEl.style.right = `${customOffset.right}px`;
      hostEl.style.bottom = `${customOffset.bottom}px`;
    });

    window.addEventListener("pointerup", () => {
      if (!dragging || !hostEl) return;
      dragging = false;
      hostEl.style.transition =
        "right 0.2s cubic-bezier(0.22,1,0.36,1),bottom 0.2s cubic-bezier(0.22,1,0.36,1)";
    });

    document.body.appendChild(hostEl);
    return shadowRoot;
  }

  function removeWidget() {
    if (hostEl) {
      hostEl.remove();
      hostEl = null;
      shadowRoot = null;
    }
  }

  function updatePeekContent() {
    if (!shadowRoot || !currentProduct) return;
    const pKey = PERSONAS[prefs.persona] ? prefs.persona : "strict_dad";
    const meta = PERSONAS[pKey];
    const amtFormatted = formatInr(currentProduct.amountInr);
    const avatarUrl = chrome.runtime.getURL(meta.avatar);

    hostEl.style.setProperty("--pk-accent", meta.accent);
    hostEl.style.setProperty("--pk-ring", meta.ring);

    const avatarEl = shadowRoot.querySelector('[data-el="avatar"]');
    if (avatarEl.getAttribute("src") !== avatarUrl) {
      avatarEl.style.opacity = "0";
      window.setTimeout(() => {
        avatarEl.src = avatarUrl;
        avatarEl.alt = meta.shortLabel;
        avatarEl.style.opacity = "1";
      }, 90);
    }

    const headlineEl = shadowRoot.querySelector('[data-el="headline"]');
    headlineEl.textContent = isNudgeMode
      ? meta.nudgeLine(amtFormatted)
      : meta.peekLine(amtFormatted);

    const itemEl = shadowRoot.querySelector('[data-el="item"]');
    itemEl.innerHTML = `${escapeHtml(currentProduct.itemName)}${amtFormatted ? ` · <strong>₹${amtFormatted}</strong>` : ""}`;

    shadowRoot
      .querySelector('[data-el="badge"]')
      .classList.toggle("visible", Boolean(currentProduct.hasTrapAlert));
    shadowRoot
      .querySelector('[data-el="live-pill"]')
      .classList.toggle("visible", hasLiveCall && !isCallOpen);

    shadowRoot.querySelector('[data-action="call"]').textContent =
      hasLiveCall && !isCallOpen ? `📞 Resume ${meta.shortLabel} Call` : `📞 ${meta.cta}`;
    shadowRoot
      .querySelector('[data-action="ignore"]')
      .classList.toggle("visible", isNudgeMode);

    shadowRoot.querySelectorAll("[data-persona]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-persona") === pKey);
    });
  }

  function syncVisibility() {
    if (!shadowRoot) return;
    const peek = shadowRoot.querySelector('[data-el="peek"]');
    const frame = shadowRoot.querySelector('[data-el="frame"]');
    peek.classList.toggle("pk-hidden", isCallOpen);
    frame.classList.toggle("pk-hidden", !isCallOpen);
    updatePeekContent();
  }

  function openInPageCall() {
    if (!currentProduct) return;
    ensureShell();
    const pKey = PERSONAS[prefs.persona] ? prefs.persona : "strict_dad";
    const meta = PERSONAS[pKey];
    const desiredUrl = buildCallUrl(pKey);

    shadowRoot.querySelector('[data-el="frame-label"]').textContent = `pakkalu · ${meta.shortLabel}`;
    shadowRoot.querySelector('[data-el="loader-text"]').textContent = `Connecting to ${meta.shortLabel}…`;

    const iframe = shadowRoot.querySelector('[data-el="iframe"]');
    const loader = shadowRoot.querySelector('[data-el="loader"]');

    // Only reload iframe if persona/product URL actually changed!
    if (activeIframeUrl !== desiredUrl) {
      activeIframeUrl = desiredUrl;
      iframe.classList.remove("ready");
      loader.classList.remove("done");
      iframe.src = desiredUrl;
    }

    hasLiveCall = true;
    isCallOpen = true;
    syncVisibility();
  }

  function renderWidget(opts = {}) {
    if (!prefs.enabled || !currentProduct) {
      isCallOpen = false;
      hasLiveCall = false;
      removeWidget();
      return;
    }
    isNudgeMode = Boolean(opts.nudge);
    if (!isNudgeMode && !isCallOpen && dismissedUrls.has(location.href)) {
      removeWidget();
      return;
    }

    const wasMounted = Boolean(hostEl && document.body?.contains(hostEl));
    ensureShell();
    updatePeekContent();

    const peek = shadowRoot.querySelector('[data-el="peek"]');
    peek.classList.toggle("pk-nudge-ring", isNudgeMode);
    if (isNudgeMode) {
      peek.classList.remove("pk-enter", "pk-nudge");
      void peek.offsetWidth; // restart crisp shake animation
      peek.classList.add("pk-nudge");
    } else if (!wasMounted) {
      peek.classList.add("pk-enter");
    }

    if (opts.nudge) {
      isCallOpen = false;
    }
    syncVisibility();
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

    const amazonBuy = el.closest(
      '#buy-now-button, #submit\\.buy-now, #submit\\.buy-now-announce, input[name="proceedToRetailCheckout"]',
    );
    if (amazonBuy) return amazonBuy;

    const candidate = el.closest('button, a, input[type="submit"], [role="button"]');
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

    // Flipkart atomic <div> "Buy now"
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

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.enabled) prefs.enabled = Boolean(changes.enabled.newValue);
    if (changes.persona) prefs.persona = changes.persona.newValue || "strict_dad";
    if (changes.language) prefs.language = changes.language.newValue || "hi-IN";
    if (changes.appBaseUrl) prefs.appBaseUrl = changes.appBaseUrl.newValue || DEFAULT_APP_BASE;
    if (!prefs.enabled) {
      removeWidget();
    } else if (shadowRoot) {
      updatePeekContent();
    } else {
      runScrape();
    }
  });

  chrome.storage.sync.get(prefs, (stored) => {
    prefs = { ...prefs, ...stored };
    lastUrl = location.href;
    window.setTimeout(runScrape, 1000);

    window.setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        pendingBuyElement = null;
        isNudgeMode = false;
        isCallOpen = false;
        hasLiveCall = false;
        activeIframeUrl = "";
        window.setTimeout(runScrape, 900);
      }
    }, 1400);
  });
})();
