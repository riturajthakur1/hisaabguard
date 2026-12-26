"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  Copy,
  Equal,
  LoaderCircle,
  Lock,
  Smartphone,
  Volume2,
} from "lucide-react";
import IosMenuDrawer from "@/components/IosMenuDrawer";
import PersonaAvatar from "@/components/PersonaAvatar";
import { formatInr } from "@/lib/format";
import {
  PAPAPAY_LANGUAGES,
  PARENT_PERSONAS,
  PERSONA_META,
  type PapaPayLanguage,
  type ParentPersona,
  type XrayAudit,
} from "@/lib/papapay-types";

const PROD_ORIGIN = "https://hisaabguard.vercel.app";

export default function IphoneShortcutPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [persona, setPersona] = useState<ParentPersona>("strict_dad");
  const [language, setLanguage] = useState<PapaPayLanguage>("hi-IN");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedResumeUrl, setCopiedResumeUrl] = useState(false);
  const [wsToken, setWsToken] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/shortcut-roast", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { wsToken?: string } | null) => {
        if (active && data?.wsToken) setWsToken(data.wsToken);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // In-page live tester (lets user verify their Blinkit/Swiggy screenshot immediately)
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [audioFinished, setAudioFinished] = useState(false);
  const [testResult, setTestResult] = useState<{
    audit: XrayAudit;
    replyText: string;
    audioBase64: string;
    courtroomUrl: string;
  } | null>(null);

  const endpointUrl = wsToken
    ? `${PROD_ORIGIN}/api/shortcut-roast?persona=${persona}&language=${language}&wsToken=${encodeURIComponent(wsToken)}`
    : `${PROD_ORIGIN}/api/shortcut-roast?persona=${persona}&language=${language}`;
  const resumeUrl = `${PROD_ORIGIN}/?resume=latest&persona=${persona}&language=${language}`;

  async function copyEndpoint() {
    await navigator.clipboard.writeText(endpointUrl).catch(() => undefined);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2500);
  }

  async function copyResumeUrl() {
    await navigator.clipboard.writeText(resumeUrl).catch(() => undefined);
    setCopiedResumeUrl(true);
    setTimeout(() => setCopiedResumeUrl(false), 2500);
  }

  async function handleTestUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setTestError("Screenshot must be under 5 MB.");
      return;
    }
    setTestError(null);
    setTestResult(null);
    setAudioFinished(false);
    setTesting(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        `/api/shortcut-roast?persona=${encodeURIComponent(persona)}&language=${encodeURIComponent(language)}&format=json`,
        { method: "POST", body: form },
      );
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setTestError((data as { error?: string } | null)?.error ?? "Could not scan screenshot.");
        return;
      }
      setTestResult(
        data as {
          audit: XrayAudit;
          replyText: string;
          audioBase64: string;
          courtroomUrl: string;
        },
      );
    } catch {
      setTestError("Network error while testing screenshot.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:max-w-lg sm:shadow-[0_0_60px_-15px_rgba(17,19,24,0.12)]">
      <div
        aria-hidden="true"
        className="pp-glow-drift pp-glow-dad pointer-events-none fixed inset-x-0 bottom-0 h-[44vh]"
      />

      {/* iOS Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-paper/85 px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Equal className="size-[18px]" aria-hidden="true" />
        </button>

        <h1 className="font-serif text-[19px] font-semibold tracking-tight text-ink">
          iPhone Back-Tap
        </h1>

        <Link
          href="/vault"
          aria-label="Open Papa's Vault"
          className="pp-ios-circle flex size-10 items-center justify-center rounded-full text-ink transition active:scale-95"
        >
          <Lock className="size-4" aria-hidden="true" />
        </Link>
      </header>

      <main className="relative z-10 flex flex-1 flex-col gap-4 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-2">
        {/* Hero Pitch */}
        <section className="pp-fade-up rounded-3xl bg-surface p-4 text-center ring-1 ring-line/70">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-ink text-white shadow-sm">
            <Smartphone className="size-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
            {PERSONA_META[persona].shortLabel} speaks right over Blinkit.
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            Double-tap the back of your iPhone on{" "}
            <strong>Blinkit, Zepto, Swiggy, Amazon, or GPay</strong>. Takes a silent
            screenshot and plays {PERSONA_META[persona].shortLabel}&apos;s live voice critique{" "}
            <strong>without leaving the app</strong>.
          </p>
        </section>

        {/* Step 1: Pick Persona + Language -> Copy URL */}
        <section className="pp-fade-up space-y-3 rounded-3xl border border-line bg-paper p-4 shadow-sm">
          <p className="text-xs font-semibold text-ink">
            1. Pick who speaks &amp; copy your Shortcut URL
          </p>

          <div className="grid grid-cols-3 gap-1.5">
            {PARENT_PERSONAS.map((pid) => (
              <button
                key={pid}
                type="button"
                onClick={() => setPersona(pid)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 py-2 text-xs font-semibold transition ${
                  persona === pid
                    ? "bg-ink text-white shadow-sm"
                    : "bg-surface text-ink ring-1 ring-line"
                }`}
              >
                <PersonaAvatar persona={pid} size="sm" variant="circle" />
                {PERSONA_META[pid].shortLabel}
              </button>
            ))}
          </div>

          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as PapaPayLanguage)}
            className="w-full rounded-2xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink outline-none"
          >
            {PAPAPAY_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
            <code className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-ink-soft">
              {endpointUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyEndpoint()}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sarvam-forest px-3 py-1.5 text-[11px] font-semibold text-white transition active:scale-95"
            >
              {copiedUrl ? (
                <>
                  <Check className="size-3" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3" aria-hidden="true" />
                  Copy URL
                </>
              )}
            </button>
          </div>
        </section>

        {/* Step 2: 3-Block Apple Shortcut Recipe */}
        <section className="pp-fade-up space-y-2.5 rounded-3xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-xs font-semibold text-ink">
            2. Create a 3-block Shortcut (Apple Shortcuts app)
          </p>
          <ol className="space-y-2 text-xs text-ink-soft">
            <li className="rounded-2xl bg-paper p-3 ring-1 ring-line/60">
              <strong className="text-ink">Block 1 — Take Screenshot</strong>
              <p className="mt-0.5 text-[11px]">
                Open <strong>Shortcuts</strong> → tap <strong>+</strong> → name it{" "}
                <strong>PakkaLu</strong> → add action <code>Take Screenshot</code>.
              </p>
            </li>
            <li className="rounded-2xl bg-paper p-3 ring-1 ring-line/60">
              <strong className="text-ink">Block 2 — Get Contents of URL</strong>
              <p className="mt-0.5 text-[11px]">
                Paste the copied URL above → tap the <code>&gt;</code> arrow → set{" "}
                <strong>Method</strong> to <code>POST</code> → set{" "}
                <strong>Request Body</strong> to <code>File</code> → tap{" "}
                <strong>File</strong> and pick <code>Screenshot</code>.
              </p>
            </li>
            <li className="rounded-2xl bg-paper p-3 ring-1 ring-line/60">
              <strong className="text-ink">Block 3 — Play Sound</strong>
              <p className="mt-0.5 text-[11px]">
                Add action <code>Play Sound</code> (it automatically plays the MP3 from{" "}
                <code>Contents of URL</code>!).
              </p>
            </li>
            <li className="rounded-2xl bg-paper p-3 ring-1 ring-line/60">
              <strong className="text-ink">Block 4 (Connected Reply!) — URL + Open URLs</strong>
              <p className="mt-0.5 text-[11px]">
                Add a <code>URL</code> action with the plain link below, then add{" "}
                <code>Open URLs</code> pointing to that <code>URL</code> variable. Because
                Block 2 includes your private vault token, Safari opens the{" "}
                <strong>exact same conversation</strong> where{" "}
                {PERSONA_META[persona].shortLabel} just reacted to your screenshot!
              </p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-ink-soft">
                  {resumeUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyResumeUrl()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[10px] font-semibold text-white transition active:scale-95"
                >
                  {copiedResumeUrl ? (
                    <>
                      <Check className="size-3" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-3" aria-hidden="true" />
                      Copy URL
                    </>
                  )}
                </button>
              </div>
            </li>
          </ol>

          <div className="rounded-2xl bg-[#EDF4E6] p-3 text-[11.5px] text-sarvam-forest">
            <strong>3. Trigger from ANY app:</strong> Open iPhone{" "}
            <strong>Settings → Accessibility → Touch → Back Tap → Double Tap</strong>{" "}
            → pick <strong>PakkaLu</strong>{" "}
            <em>(or map it to your iPhone Action Button)</em>.
          </div>
        </section>

        {/* Live Tester right here */}
        <section className="pp-fade-up space-y-3 rounded-3xl border border-line bg-paper p-4 shadow-sm">
          <p className="text-xs font-semibold text-ink">
            Test it right here with a Blinkit / Swiggy screenshot
          </p>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-surface/70 px-4 py-4 text-xs font-semibold text-ink transition hover:border-ink/40">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={testing}
              onChange={handleTestUpload}
              className="sr-only"
            />
            {testing ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Document AI → Prism → Bulbul speaking…
              </>
            ) : (
              <>
                <Camera className="size-4" aria-hidden="true" />
                Upload a Checkout Screenshot to Hear {PERSONA_META[persona].shortLabel}
              </>
            )}
          </label>

          {testError && (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {testError}
            </p>
          )}

          {testResult && (
            <div className="pp-fade-up space-y-2.5 rounded-2xl bg-surface p-3.5 ring-1 ring-line">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-ink">{testResult.audit.title}</span>
                <span className="shrink-0 font-mono font-bold text-ink">
                  {formatInr(testResult.audit.trueTotalInr)}
                </span>
              </div>

              {/* Exact extracted numbers for transparency */}
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-paper p-2 text-center ring-1 ring-line/60">
                <div>
                  <p className="text-[10px] text-ink-soft">Sticker</p>
                  <p className="font-mono text-xs font-semibold text-ink">
                    {formatInr(testResult.audit.stickerPriceInr)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ink-soft">Extra</p>
                  <p className="font-mono text-xs font-semibold text-ink">
                    {testResult.audit.hiddenExtraInr > 0
                      ? `+${formatInr(testResult.audit.hiddenExtraInr)}`
                      : "₹0"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ink-soft">To Pay</p>
                  <p className="font-mono text-xs font-semibold text-ink">
                    {formatInr(testResult.audit.trueTotalInr)}
                  </p>
                </div>
              </div>

              {testResult.audit.darkPatterns.length > 0 ? (
                <ul className="space-y-1 rounded-xl bg-paper p-2.5 text-[11px] ring-1 ring-line/60">
                  {testResult.audit.darkPatterns.map((dp, i) => (
                    <li key={`${dp.type}-${i}`} className="flex items-start justify-between gap-2">
                      <span className="text-ink-soft">
                        <strong className="text-ink">{dp.label}</strong> — {dp.evidence}
                      </span>
                      {dp.amountInr > 0 && (
                        <span className="shrink-0 font-mono font-semibold text-ink">
                          +{formatInr(dp.amountInr)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl bg-paper px-2.5 py-2 text-[11px] text-ink-soft ring-1 ring-line/60">
                  No hidden fees or dark patterns spotted on this screenshot.
                </p>
              )}

              <p className="text-xs leading-relaxed text-ink">
                &ldquo;{testResult.replyText}&rdquo;
              </p>
              <div className="flex items-center gap-2">
                <Volume2 className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
                <audio
                  controls
                  autoPlay
                  onEnded={() => setAudioFinished(true)}
                  className="h-8 w-full"
                  src={`data:audio/mpeg;base64,${testResult.audioBase64}`}
                />
              </div>
              <Link
                href={`/?xrayId=${encodeURIComponent(testResult.audit.id)}&persona=${persona}&language=${language}`}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-sarvam-forest px-4 py-2.5 text-xs font-semibold text-white transition ${
                  audioFinished ? "ring-2 ring-sarvam-forest/40 ring-offset-2" : ""
                }`}
              >
                {audioFinished
                  ? `Your Turn — Reply Live to ${PERSONA_META[persona].shortLabel}`
                  : `Continue Live Call with ${PERSONA_META[persona].shortLabel}`}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>
      </main>

      <IosMenuDrawer open={menuOpen} active="iphone" onClose={() => setMenuOpen(false)} />
    </div>
  );
}
