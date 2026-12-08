import { useEffect, useRef, useState, type FormEvent } from "react";

import { loadCustomer, type Customer } from "../lib/customer";

interface Props {
  seatLabels: string[];
  busy: boolean;
  error: string | null;
  onSubmit: (customer: Customer) => void;
  onClose: () => void;
}

/** Same rule as the API: 10 digits starting 6-9, after stripping +91 / 0 / spaces. */
export function isValidPhone(raw: string) {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits);
}

/** Asks for name and phone before the hold starts, so the 5-minute timer is not spent typing. */
export function DetailsDialog({ seatLabels, busy, error, onSubmit, onClose }: Props) {
  const [customer, setCustomer] = useState<Customer>(loadCustomer);
  const [touched, setTouched] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const nameError = customer.name.trim() ? null : "Enter your name.";
  const phoneError = isValidPhone(customer.phone) ? null : "Enter a valid 10-digit mobile number.";

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (nameError || phoneError) return;
    onSubmit({ name: customer.name.trim(), phone: customer.phone.trim() });
  }

  const field =
    "mt-1.5 w-full rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 text-stone-100 placeholder:text-stone-600 focus:border-brand-400 focus:outline-none";

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => !busy && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="details-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        noValidate
        className="w-full max-w-sm rounded-2xl border border-stone-800 bg-stone-900 p-6 shadow-2xl"
      >
        <h2 id="details-title" className="text-lg font-semibold">
          Who is this booking for?
        </h2>
        <p className="mt-1 text-sm text-stone-400">
          Seats {seatLabels.join(", ")}. We hold them for 5 minutes while you confirm.
        </p>

        <label className="mt-5 block text-sm font-medium text-stone-300">
          Name
          <input
            ref={nameRef}
            className={field}
            value={customer.name}
            onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
            autoComplete="name"
            maxLength={100}
            placeholder="Your name"
            aria-invalid={touched && !!nameError}
          />
        </label>
        {touched && nameError && <p className="mt-1 text-xs text-red-400">{nameError}</p>}

        <label className="mt-4 block text-sm font-medium text-stone-300">
          Mobile number
          <input
            className={field}
            value={customer.phone}
            onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            aria-invalid={touched && !!phoneError}
          />
        </label>
        {touched && phoneError ? (
          <p className="mt-1 text-xs text-red-400">{phoneError}</p>
        ) : (
          <p className="mt-1 text-xs text-stone-500">You will use it to find or cancel this booking.</p>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-red-950/50 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex-1 rounded-xl border border-stone-700 px-4 py-2.5 text-sm font-medium hover:bg-stone-800 disabled:opacity-50"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-stone-950 hover:bg-brand-400 disabled:opacity-60"
          >
            {busy ? "Holding seats…" : "Hold seats"}
          </button>
        </div>
      </form>
    </div>
  );
}
