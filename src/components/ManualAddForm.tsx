"use client";

import { useState } from "react";
import { AlertCircle, Check, ChevronDown, Plus } from "lucide-react";
import { CATEGORIES, LIMITS, PAYMENT_MODES } from "@/lib/constants";
import { formatInr } from "@/lib/format";
import type { Category, PaymentMode } from "@/lib/types";

interface ManualAddFormProps {
  onSaved: () => void | Promise<void>;
}

const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  upi: "UPI",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

/**
 * Zero-credit fallback: type an expense when the mic is unavailable or Sarvam
 * is temporarily down. Saves with source = "manual" through /api/transactions.
 */
export default function ManualAddForm({ onSaved }: ManualAddFormProps) {
  const [open, setOpen] = useState(false);
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<Category>("Other");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("upi");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const trimmedMerchant = merchant.trim();
    const amountValue = Number(amount);

    if (!trimmedMerchant) {
      setError("Add a merchant or description, e.g. Swiggy.");
      return;
    }
    if (!Number.isFinite(amountValue) || amountValue < LIMITS.minAmountInr) {
      setError(`Enter an amount of at least ₹${LIMITS.minAmountInr}.`);
      return;
    }
    if (amountValue > LIMITS.maxAmountInr) {
      setError("That amount looks too large. Check the rupees value.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        merchant: trimmedMerchant,
        amountInr: Math.round(amountValue * 100) / 100,
        category,
        paymentMode,
      };
      if (note.trim()) payload.note = note.trim();

      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          (data as { error?: string } | null)?.error ??
          `Could not save that expense (HTTP ${response.status}).`;
        setError(message);
        return;
      }

      setSuccess(`Added ${trimmedMerchant} · ${formatInr(amountValue)}`);
      setMerchant("");
      setAmount("");
      setNote("");
      await onSaved();
    } catch {
      setError("Network error — couldn't reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="manual-add-title"
      className="rounded-2xl border border-line bg-surface shadow-sm"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="manual-add-panel"
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left transition hover:bg-paper/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/35 sm:px-5"
      >
        <span className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-lg border border-line bg-paper text-ink-soft">
            <Plus className="size-3.5" aria-hidden="true" />
          </span>
          <span>
            <span
              id="manual-add-title"
              className="block text-sm font-semibold tracking-tight text-ink"
            >
              Add manually
            </span>
            <span className="block text-xs text-ink-soft">
              No mic? Type an expense — uses zero Sarvam credits.
            </span>
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 text-ink-soft transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <form
          id="manual-add-panel"
          onSubmit={handleSubmit}
          noValidate
          className="border-t border-line px-4 py-4 sm:px-5"
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-xs font-medium text-ink-soft sm:col-span-1">
              Amount (₹)
              <input
                type="number"
                inputMode="decimal"
                min={LIMITS.minAmountInr}
                step="0.01"
                placeholder="240"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 font-mono text-sm text-ink shadow-sm outline-none transition placeholder:text-ink-soft/50 focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
            <label className="col-span-2 text-xs font-medium text-ink-soft sm:col-span-1">
              Merchant / what was it?
              <input
                type="text"
                placeholder="Swiggy"
                value={merchant}
                maxLength={LIMITS.maxMerchantChars}
                onChange={(event) => setMerchant(event.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink shadow-sm outline-none transition placeholder:text-ink-soft/50 focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Category
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as Category)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink shadow-sm outline-none transition focus:border-signal focus:ring-2 focus:ring-signal/25"
              >
                {CATEGORIES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-ink-soft">
              Paid via
              <select
                value={paymentMode}
                onChange={(event) => setPaymentMode(event.target.value as PaymentMode)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink shadow-sm outline-none transition focus:border-signal focus:ring-2 focus:ring-signal/25"
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {PAYMENT_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 text-xs font-medium text-ink-soft">
              Note <span className="font-normal text-ink-soft/70">(optional)</span>
              <input
                type="text"
                placeholder="Lunch with team"
                value={note}
                maxLength={LIMITS.maxNoteChars}
                onChange={(event) => setNote(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink shadow-sm outline-none transition placeholder:text-ink-soft/50 focus:border-signal focus:ring-2 focus:ring-signal/25"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
          {success && (
            <p
              role="status"
              className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
            >
              <Check className="size-3.5" aria-hidden="true" />
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper shadow-sm transition hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/40 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {submitting ? "Saving…" : "Save expense"}
          </button>
        </form>
      )}
    </section>
  );
}
