const DEFAULT_APP_BASE = "https://hisaabguard.vercel.app";

const enabledToggle = document.getElementById("enabledToggle");
const personaCards = document.querySelectorAll(".p-card");
const languageSelect = document.getElementById("languageSelect");
const serverSelect = document.getElementById("serverSelect");
const startCallBtn = document.getElementById("startCallBtn");
const openVaultBtn = document.getElementById("openVaultBtn");

function markPersona(selected) {
  personaCards.forEach((card) => {
    card.classList.toggle("active", card.getAttribute("data-persona") === selected);
  });
}

chrome.storage.sync.get(
  {
    enabled: true,
    persona: "strict_dad",
    language: "hi-IN",
    appBaseUrl: DEFAULT_APP_BASE,
  },
  (prefs) => {
    enabledToggle.checked = Boolean(prefs.enabled);
    markPersona(prefs.persona || "strict_dad");
    languageSelect.value = prefs.language || "hi-IN";
    serverSelect.value =
      prefs.appBaseUrl === "http://localhost:3000"
        ? "http://localhost:3000"
        : DEFAULT_APP_BASE;
  },
);

enabledToggle.addEventListener("change", () => {
  chrome.storage.sync.set({ enabled: enabledToggle.checked });
});

personaCards.forEach((card) => {
  card.addEventListener("click", () => {
    const persona = card.getAttribute("data-persona");
    if (!persona) return;
    markPersona(persona);
    chrome.storage.sync.set({ persona });
  });
});

languageSelect.addEventListener("change", () => {
  chrome.storage.sync.set({ language: languageSelect.value });
});

serverSelect.addEventListener("change", () => {
  chrome.storage.sync.set({ appBaseUrl: serverSelect.value });
});

startCallBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({
    type: "OPEN_PAKKALOON_CALL",
    language: languageSelect.value,
  });
  window.close();
});

openVaultBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({
    type: "OPEN_PAKKALOON_PAGE",
    path: "/vault",
  });
  window.close();
});
