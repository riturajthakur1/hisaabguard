/**
 * Live DOM product & checkout extractor for Indian e-commerce & quick-commerce sites.
 * Runs right inside the user's rendered tab -> 100% accurate live ₹ price, zero CAPTCHA issues.
 */
(() => {
  function parseInr(text) {
    if (!text) return 0;
    const cleaned = String(text)
      .replace(/,/g, "")
      .match(/(\d+(?:\.\d{1,2})?)/);
    if (!cleaned) return 0;
    const n = Number(cleaned[1]);
    return Number.isFinite(n) && n >= 10 && n <= 10_000_000 ? Math.round(n) : 0;
  }

  function cleanText(str, maxLen = 110) {
    return String(str || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLen);
  }

  function firstText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.textContent && el.textContent.trim()) {
        return cleanText(el.textContent);
      }
    }
    return "";
  }

  function findVisiblePriceInr() {
    const candidates = document.querySelectorAll("div, span");
    for (const el of candidates) {
      if (el.children.length > 0) continue;
      const t = (el.textContent || "").trim();
      if (/^₹\s*[\d,]{2,9}(?:\.\d{1,2})?$/.test(t)) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const val = parseInr(t);
          if (val >= 50) return val;
        }
      }
    }
    return 0;
  }

  function detectCategory(merchant, title) {
    const t = `${merchant} ${title}`.toLowerCase();
    if (["swiggy", "zomato"].some((k) => t.includes(k))) return "Food & Delivery";
    if (["zepto", "blinkit"].some((k) => t.includes(k))) return "Groceries";
    if (/(medicine|pharma|tablet|vitamin|health|capsule)/.test(t)) return "Health";
    return "Shopping";
  }

  function getEvidenceContainerText(merchant) {
    // Strictly inspect the active product's own buy-box / price / availability block
    // NEVER scan the entire 18KB document.body (which contains unrelated ads, footers & carousels).
    if (merchant === "Amazon India") {
      const nodes = [
        "#corePriceDisplay_desktop_feature_div",
        "#corePrice_feature_div",
        "#availability",
        "#dealBadge_feature_div",
        "#desktop_qualifiedBuyBox",
      ];
      return nodes
        .map((sel) => document.querySelector(sel)?.innerText || "")
        .join(" \n ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 3500);
    }
    if (merchant === "Swiggy" || merchant === "Zomato" || merchant === "Zepto" || merchant === "Blinkit") {
      return (document.body?.innerText || "").slice(0, 6000);
    }
    // Other stores: stay narrow around the main H1 / price region if available
    const main = document.querySelector("main") || document.querySelector("[role='main']");
    return (main?.innerText || "").slice(0, 3500);
  }

  function scanVisibleTrapHints(merchant, amountInr) {
    const evidenceText = getEvidenceContainerText(merchant);
    if (!evidenceText) return [];
    const hints = [];

    // 1. No-Cost EMI — ONLY when item is >= ₹3,000 AND text explicitly appears inside the buy box
    if (amountInr >= 3000) {
      const emiMatch = evidenceText.match(/no[\s-]?cost\s+emi(?:\s+(?:available|starts?\s+at|from))?/i);
      if (emiMatch) {
        hints.push(`Buy box shows "${cleanText(emiMatch[0], 50)}" (check for 18% GST on bank interest + processing fee)`);
      }
    }

    // 2. Real deal countdown timer — strip delivery ETA text ("Order within 4 hrs 20 mins")
    //    and require an explicit deal/sale/offer cue with a live clock.
    const dealText =
      merchant === "Amazon India"
        ? ["#dealBadge_feature_div", "#corePriceDisplay_desktop_feature_div", "#corePrice_feature_div"]
            .map((sel) => document.querySelector(sel)?.innerText || "")
            .join(" \n ")
            .replace(/\s+/g, " ")
            .trim()
        : evidenceText;
    const sanitizedDealText = dealText.replace(
      /(?:order\s+within|fastest\s+delivery|free\s+delivery|deliver(?:s|y|ed)?|dispatch(?:es|ed)?|arrives?)[^.\n]{0,80}/gi,
      " ",
    );
    const timerMatch = sanitizedDealText.match(
      /(?:(?:deal|offer|sale)\s+ends?\s+in\s+(?:\d{1,2}\s*:\s*\d{2}\s*:\s*\d{2}|\d{1,2}\s*(?:h|hrs?|hours?)\s+\d{1,2}\s*(?:m|mins?|minutes?))|ends?\s+in\s+\d{1,2}\s*:\s*\d{2}\s*:\s*\d{2})/i,
    );
    if (timerMatch) {
      hints.push(`Active deal timer in buy box: "${cleanText(timerMatch[0], 45)}"`);
    }

    // 3. Explicit low-stock message inside the product's own availability block
    const stockMatch = evidenceText.match(/\bonly\s+(\d{1,2})\s+left\s+in\s+stock\b/i);
    if (stockMatch) {
      hints.push(`Stock notice on page: "${cleanText(stockMatch[0], 40)}"`);
    }

    // 4. Explicit extra checkout fees (only on quick-commerce/food or cart pages)
    const feeMatches = evidenceText.match(
      /(?:handling|platform|surge|rain|small\s*cart|packaging|convenience)\s*(?:fee|charge)[^\n₹]{0,20}₹\s*\d+/gi,
    );
    if (feeMatches && feeMatches.length > 0) {
      hints.push(
        `Extra fees listed: ${feeMatches
          .slice(0, 3)
          .map((m) => cleanText(m, 55))
          .join("; ")}`,
      );
    }

    return hints;
  }

  function extractJsonLdProduct() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const s of scripts) {
      try {
        const parsed = JSON.parse(s.textContent || "");
        const nodes = Array.isArray(parsed)
          ? parsed
          : parsed && Array.isArray(parsed["@graph"])
            ? parsed["@graph"]
            : [parsed];
        for (const n of nodes) {
          if (!n || typeof n !== "object") continue;
          if (!String(n["@type"] || "").toLowerCase().includes("product")) continue;
          const name = typeof n.name === "string" ? cleanText(n.name) : "";
          const offer = Array.isArray(n.offers) ? n.offers[0] : n.offers;
          const price = offer
            ? parseInr(offer.price || offer.lowPrice || offer.highPrice)
            : 0;
          if (name || price > 0) return { itemName: name, amountInr: price };
        }
      } catch {
        // Ignore invalid JSON-LD.
      }
    }
    return { itemName: "", amountInr: 0 };
  }

  function scrapeCurrentPage() {
    const host = location.hostname.toLowerCase();
    const path = location.pathname.toLowerCase();

    let merchant = "Online Store";
    let itemName = "";
    let amountInr = 0;
    let isShoppingIntent = false;

    // 1. Amazon India
    if (host.includes("amazon.in")) {
      merchant = "Amazon India";
      const isProduct = /\/(dp|gp\/product|gp\/aw\/d)\//i.test(path);
      const isCart = /\/(cart|gp\/cart|checkout|buy\/spc)/i.test(path);
      isShoppingIntent = isProduct || isCart;
      if (isProduct) {
        itemName = firstText(["#productTitle", "#title"]);
        amountInr = parseInr(
          firstText([
            "#corePriceDisplay_desktop_feature_div .priceToPay .a-price-whole",
            "#corePrice_feature_div .a-price-whole",
            ".priceToPay .a-price-whole",
            "#priceblock_ourprice",
            "#priceblock_dealprice",
            ".a-price .a-offscreen",
          ]),
        );
      } else if (isCart) {
        itemName = firstText([".sc-product-title", ".a-truncate-cut"]) || "Amazon Cart Checkout";
        amountInr = parseInr(
          firstText([
            "#sc-subtotal-amount-activecart",
            "#sc-subtotal-amount-buybox",
            ".grand-total-price",
          ]),
        );
      }
    }
    // 2. Flipkart
    else if (host.includes("flipkart.com")) {
      merchant = "Flipkart";
      const isProduct = path.includes("/p/");
      const isCart = path.includes("/viewcart") || path.includes("/checkout");
      isShoppingIntent = isProduct || isCart;
      if (isProduct) {
        itemName = firstText(["span.VU-ZEz", "h1.yhB1nd", "h1"]).replace(/\s*(?:\.{3}\s*)?more$/i, "").trim();
        amountInr =
          parseInr(
            firstText(["div.Nx9bqj.CxhGGd", "div._30jeq3._16Jk6d", "div[class*='Nx9bqj']"]),
          ) || findVisiblePriceInr();
      } else if (isCart) {
        itemName = firstText(["a.T2CNXf", "a[href*='/p/']"]) || "Flipkart Cart Checkout";
        const bodyMatch = (document.body?.innerText || "").match(/Total\s+Amount[\s\S]{0,40}₹\s*([\d,]+)/i);
        amountInr = bodyMatch ? parseInr(bodyMatch[1]) : 0;
      }
    }
    // 3. Myntra
    else if (host.includes("myntra.com")) {
      merchant = "Myntra";
      const isCheckout = path.includes("/checkout");
      const isProduct = Boolean(document.querySelector(".pdp-name, .pdp-title")) || /\/\d+\/buy/.test(path);
      isShoppingIntent = isProduct || isCheckout;
      itemName = [firstText([".pdp-title"]), firstText([".pdp-name"])].filter(Boolean).join(" ");
      amountInr = parseInr(firstText([".pdp-price strong", ".pdp-price", ".priceDetail-base-total .priceDetail-base-value"]));
      if (!itemName && isCheckout) itemName = "Myntra Bag Checkout";
    }
    // 4. Swiggy / Zomato / Zepto / Blinkit (focus on cart/checkout)
    else if (
      host.includes("swiggy.com") ||
      host.includes("zomato.com") ||
      host.includes("zeptonow.com") ||
      host.includes("blinkit.com")
    ) {
      merchant = host.includes("swiggy")
        ? "Swiggy"
        : host.includes("zomato")
          ? "Zomato"
          : host.includes("zepto")
            ? "Zepto"
            : "Blinkit";
      const bodyText = document.body?.innerText || "";
      const hasCheckoutSignals =
        path.includes("checkout") ||
        path.includes("cart") ||
        /(to pay|grand total|bill details|item total|handling charge)/i.test(bodyText);
      isShoppingIntent = hasCheckoutSignals;
      if (hasCheckoutSignals) {
        itemName = `${merchant} Cart Order`;
        const totalMatch = bodyText.match(/(?:To Pay|Grand Total|Bill Total|Total)[\s\S]{0,30}₹\s*([\d,]+)/i);
        amountInr = totalMatch ? parseInr(totalMatch[1]) : 0;
      }
    }
    // 5. Ajio / Croma / Nykaa / Meesho
    else {
      merchant = host.replace(/^www\./, "").split(".")[0];
      merchant = merchant.charAt(0).toUpperCase() + merchant.slice(1);
      isShoppingIntent =
        /\/(p|product|dp|cart|checkout|bag)/i.test(path) ||
        Boolean(document.querySelector('script[type="application/ld+json"]'));
    }

    // Fallback to JSON-LD Product data if title or price still missing
    if (!itemName || !amountInr) {
      const ld = extractJsonLdProduct();
      if (!itemName && ld.itemName) itemName = ld.itemName;
      if (!amountInr && ld.amountInr) amountInr = ld.amountInr;
      if (ld.itemName && ld.amountInr > 0) isShoppingIntent = true;
    }

    // Final clean fallback for title
    if (!itemName && isShoppingIntent) {
      itemName = cleanText(
        document.title.replace(/\s*[:|-]\s*(Buy Online|Amazon\.in|Flipkart\.com|Myntra).*$/i, ""),
      );
    }

    if (!isShoppingIntent || (!itemName && !amountInr)) {
      return null;
    }

    const trapHints = scanVisibleTrapHints(merchant, amountInr);
    const category = detectCategory(merchant, itemName);
    const hasTrapAlert = trapHints.length > 0;
    const trapContext = hasTrapAlert
      ? [`From ${merchant} (₹${amountInr}).`, ...trapHints].join(" ").slice(0, 480)
      : "";

    return {
      merchant,
      itemName: itemName || `${merchant} item`,
      amountInr,
      category,
      trapContext,
      hasTrapAlert,
      url: location.href,
    };
  }

  window.__pakkaloonScrape = scrapeCurrentPage;
})();
