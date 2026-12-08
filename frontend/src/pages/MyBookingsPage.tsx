import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";

import { ApiError } from "../api/client";
import { useBookingsByPhone, useCancelBooking } from "../api/queries";
import type { Booking } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState, ErrorState, Spinner } from "../components/States";
import { useToast } from "../components/Toast";
import { isValidPhone, loadCustomer } from "../lib/customer";
import { formatDay, formatLongDay, formatTime } from "../lib/format";
import { useTitle } from "../lib/useTitle";

export function MyBookingsPage() {
  const [params, setParams] = useSearchParams();
  const phone = params.get("phone");
  const [input, setInput] = useState(phone ?? loadCustomer().phone);
  const [inputError, setInputError] = useState<string | null>(null);
  const bookings = useBookingsByPhone(phone);
  useTitle("My bookings");

  function search(e: FormEvent) {
    e.preventDefault();
    if (!isValidPhone(input)) return setInputError("Enter a valid 10-digit mobile number.");
    setInputError(null);
    setParams({ phone: input.trim() });
  }

  // Upcoming: live bookings first, soonest show first; cancelled ones after. Past: most recent first.
  const now = Date.now();
  const start = (b: Booking) => new Date(b.show.starts_at).getTime();
  const live = (b: Booking) => b.status === "CONFIRMED" || b.status === "HELD";
  const upcoming = (bookings.data ?? [])
    .filter((b) => start(b) > now)
    .sort((a, b) => Number(live(b)) - Number(live(a)) || start(a) - start(b));
  const past = (bookings.data ?? []).filter((b) => start(b) <= now).sort((a, b) => start(b) - start(a));

  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">My bookings</h1>
      <p className="mt-2 text-stone-400">Enter the mobile number you booked with.</p>

      <form onSubmit={search} noValidate className="mt-6 flex gap-3">
        <div className="flex-1">
          <label htmlFor="lookup-phone" className="sr-only">
            Mobile number
          </label>
          <input
            id="lookup-phone"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            aria-invalid={!!inputError}
            className="w-full rounded-xl border border-stone-700 bg-stone-950 px-4 py-3 placeholder:text-stone-600 focus:border-brand-400 focus:outline-none"
          />
          {inputError && <p className="mt-1.5 text-xs text-red-400">{inputError}</p>}
        </div>
        <button className="h-[50px] rounded-xl bg-brand-500 px-5 text-sm font-semibold text-stone-950 hover:bg-brand-400">
          Find bookings
        </button>
      </form>

      <div className="mt-8">
        {!phone ? null : bookings.isPending ? (
          <Spinner label="Finding your bookings" />
        ) : bookings.isError ? (
          <ErrorState error={bookings.error} onRetry={() => bookings.refetch()} />
        ) : bookings.data.length === 0 ? (
          <EmptyState title="No bookings for this number">
            Check the number, or{" "}
            <Link to="/" className="text-brand-400 hover:underline">
              book a show
            </Link>
            .
          </EmptyState>
        ) : (
          <>
            <BookingList title="Upcoming" bookings={upcoming} phone={phone} />
            <BookingList title="Past" bookings={past} phone={phone} />
          </>
        )}
      </div>
    </section>
  );
}

function BookingList({ title, bookings, phone }: { title: string; bookings: Booking[]; phone: string }) {
  if (bookings.length === 0) return null;
  return (
    <div className="mb-8">
      <h2 className="text-sm font-medium uppercase tracking-wider text-stone-500">{title}</h2>
      <ul className="mt-3 space-y-3">
        {bookings.map((b) => (
          <li key={b.id}>
            <BookingCard booking={b} phone={phone} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const statusStyle: Record<Booking["status"], string> = {
  CONFIRMED: "bg-emerald-500/15 text-emerald-300",
  HELD: "bg-brand-500/15 text-brand-300",
  CANCELLED: "bg-stone-800 text-stone-400",
  EXPIRED: "bg-stone-800 text-stone-400",
};
const statusText: Record<Booking["status"], string> = {
  CONFIRMED: "Confirmed",
  HELD: "Awaiting confirmation",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

function BookingCard({ booking, phone }: { booking: Booking; phone: string }) {
  const cancel = useCancelBooking();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const inactive = booking.status === "CANCELLED" || booking.status === "EXPIRED";

  function doCancel() {
    cancel.mutate(
      { bookingId: booking.id, phone },
      {
        onSuccess: () => toast(`Cancelled. Seats ${booking.seats.join(", ")} are free again.`, "success"),
        onError: (e) => toast(e instanceof ApiError ? e.message : "Could not cancel. Please try again.", "error"),
        onSettled: () => setAsking(false),
      },
    );
  }

  return (
    <article
      className={`rounded-2xl border p-5 ${
        inactive ? "border-stone-900 bg-stone-950" : "border-stone-800 bg-stone-900/60"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={`truncate font-semibold ${inactive ? "text-stone-400" : ""}`}>{booking.show.movie_title}</h3>
          <p className="mt-0.5 text-sm text-stone-400">
            {booking.show.theatre.name}, {booking.show.theatre.city}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle[booking.status]}`}>
          {statusText[booking.status]}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <dt className="text-stone-500">When</dt>
          <dd className="mt-0.5 whitespace-nowrap">
            {formatDay(booking.show.starts_at)} · {formatTime(booking.show.starts_at)}
          </dd>
        </div>
        <div>
          <dt className="text-stone-500">{booking.seats.length === 1 ? "Seat" : "Seats"}</dt>
          <dd className={`mt-0.5 font-medium ${inactive ? "text-stone-400 line-through" : "text-brand-300"}`}>
            {booking.seats.join(", ")}
          </dd>
        </div>
        <div>
          <dt className="text-stone-500">Booking ID</dt>
          <dd className="mt-0.5 font-mono text-stone-300">{booking.id.slice(0, 8).toUpperCase()}</dd>
        </div>
      </dl>

      {(booking.can_cancel || booking.status === "HELD") && (
        <div className="mt-4 flex justify-end gap-3 border-t border-stone-800 pt-4">
          {booking.status === "HELD" && (
            <Link
              to={`/checkout/${booking.id}`}
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-stone-950 hover:bg-brand-400"
            >
              Finish booking
            </Link>
          )}
          {booking.can_cancel && (
            <button
              onClick={() => setAsking(true)}
              className="rounded-xl border border-red-900/70 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-950/50"
            >
              Cancel booking
            </button>
          )}
        </div>
      )}

      {asking && (
        <ConfirmDialog
          title="Cancel this booking?"
          confirmLabel="Yes, cancel"
          danger
          busy={cancel.isPending}
          onConfirm={doCancel}
          onClose={() => setAsking(false)}
        >
          {booking.show.movie_title} on {formatLongDay(booking.show.starts_at)} at{" "}
          {formatTime(booking.show.starts_at)}, seats {booking.seats.join(", ")}. The seats will be released for
          others to book.
        </ConfirmDialog>
      )}
    </article>
  );
}
