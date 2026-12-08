import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import { useBooking, useConfirmBooking, useReleaseHold } from "../api/queries";
import type { Booking } from "../api/types";
import { ErrorState, Spinner } from "../components/States";
import { formatLongDay, formatTime } from "../lib/format";
import { useTitle } from "../lib/useTitle";

/**
 * Seconds left on the hold, ticking once a second; never below 0.
 * Counts down from the server's `hold_seconds_left`, measured from when that
 * response arrived, so a wrong clock on the user's device cannot skew it.
 */
function useSecondsLeft(secondsAtFetch: number, fetchedAt: number) {
  const deadline = fetchedAt + secondsAtFetch * 1000;
  const compute = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const [left, setLeft] = useState(compute);
  useEffect(() => {
    setLeft(compute());
    const timer = setInterval(() => setLeft(compute()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return left;
}

export function CheckoutPage() {
  const bookingId = useParams().bookingId!;
  const booking = useBooking(bookingId);
  useTitle(booking.data?.status === "CONFIRMED" ? "Booked" : "Checkout");

  if (booking.isPending) return <Spinner label="Loading your booking" />;
  if (booking.isError) return <ErrorState error={booking.error} onRetry={() => booking.refetch()} />;

  const data = booking.data;
  if (data.status === "CONFIRMED") return <Confirmed booking={data} />;
  if (data.status === "HELD") return <Holding booking={data} fetchedAt={booking.dataUpdatedAt} />;
  return (
    <Ended booking={data}>
      {data.status === "EXPIRED"
        ? "Your 5-minute hold ran out, so these seats were released."
        : "This hold was released, so these seats are no longer reserved for you."}
    </Ended>
  );
}

function Holding({ booking, fetchedAt }: { booking: Booking; fetchedAt: number }) {
  const navigate = useNavigate();
  const confirm = useConfirmBooking();
  const release = useReleaseHold();
  const secondsLeft = useSecondsLeft(booking.hold_seconds_left ?? 0, fetchedAt);
  const [error, setError] = useState<string | null>(null);

  const expired = secondsLeft === 0 || (confirm.error instanceof ApiError && confirm.error.code === "HOLD_EXPIRED");
  if (expired) {
    return <Ended booking={booking}>Your 5-minute hold ran out before you confirmed, so the seats were released.</Ended>;
  }

  const urgent = secondsLeft <= 60;
  const mm = Math.floor(secondsLeft / 60);
  const ss = String(secondsLeft % 60).padStart(2, "0");

  function onConfirm() {
    setError(null);
    // Success refetches the booking, which re-renders this page as <Confirmed>.
    confirm.mutate(booking.id, {
      onError: (e) => setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."),
    });
  }

  function onBack() {
    // Give the seats back now instead of making others wait for the timer.
    release.mutate(booking.id, { onSettled: () => navigate(`/shows/${booking.show.id}`) });
  }

  return (
    <section className="mx-auto max-w-lg">
      <h1 className="text-2xl font-semibold tracking-tight">Confirm your booking</h1>
      <div
        role="timer"
        aria-live="off"
        className={`mt-5 flex items-center justify-between rounded-2xl border px-5 py-4 ${
          urgent ? "border-red-800 bg-red-950/40" : "border-brand-500/40 bg-brand-500/10"
        }`}
      >
        <div>
          <p className={`text-sm font-medium ${urgent ? "text-red-200" : "text-brand-300"}`}>Seats held for you</p>
          <p className="text-xs text-stone-400">They are released automatically when the timer ends.</p>
        </div>
        <p
          className={`text-3xl font-semibold tabular-nums ${urgent ? "text-red-300" : "text-brand-300"}`}
          aria-label={`${mm} minutes ${ss} seconds left`}
        >
          {mm}:{ss}
        </p>
      </div>

      <Summary booking={booking} />

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-950/50 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}

      <div className="mt-6 flex gap-3">
        <button
          onClick={onBack}
          disabled={confirm.isPending || release.isPending}
          className="flex-1 rounded-xl border border-stone-700 px-4 py-3 text-sm font-medium hover:bg-stone-800 disabled:opacity-50"
        >
          {release.isPending ? "Releasing…" : "Back, change seats"}
        </button>
        <button
          onClick={onConfirm}
          disabled={confirm.isPending || release.isPending}
          className="flex-[1.4] rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-stone-950 shadow-lg shadow-brand-500/20 hover:bg-brand-400 disabled:opacity-60"
        >
          {confirm.isPending ? "Confirming…" : "Confirm booking"}
        </button>
      </div>
      <p className="mt-3 text-center text-xs text-stone-500">No payment needed for this demo.</p>
    </section>
  );
}

function Confirmed({ booking }: { booking: Booking }) {
  return (
    <section className="mx-auto max-w-lg text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M5 12.5 10 17l9-10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">You're booked!</h1>
      <p className="mt-1 text-stone-400">Enjoy the show, {booking.customer_name.split(" ")[0]}.</p>

      <div className="text-left">
        <Summary booking={booking} />
      </div>
      <p className="mt-3 text-xs text-stone-500">
        Booking ID <span className="font-mono text-stone-300">{booking.id.slice(0, 8).toUpperCase()}</span>
      </p>

      <div className="mt-6 flex gap-3">
        <Link
          to={`/bookings?phone=${booking.phone}`}
          className="flex-1 rounded-xl border border-stone-700 px-4 py-3 text-sm font-medium hover:bg-stone-800"
        >
          My bookings
        </Link>
        <Link
          to={`/theatres/${booking.show.theatre.id}`}
          className="flex-1 rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-stone-950 hover:bg-brand-400"
        >
          Book more
        </Link>
      </div>
    </section>
  );
}

function Ended({ booking, children }: { booking: Booking; children: ReactNode }) {
  return (
    <section className="mx-auto max-w-lg text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Seats released</h1>
      <p className="mt-2 text-stone-400">{children}</p>
      <Link
        to={`/shows/${booking.show.id}`}
        className="mt-6 inline-block rounded-xl bg-brand-500 px-5 py-3 text-sm font-semibold text-stone-950 hover:bg-brand-400"
      >
        Pick seats again
      </Link>
    </section>
  );
}

function Summary({ booking }: { booking: Booking }) {
  const row = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-stone-400">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
  return (
    <dl className="mt-6 divide-y divide-stone-800 rounded-2xl border border-stone-800 bg-stone-900/60 px-5 py-2 text-sm">
      {row("Movie", booking.show.movie_title)}
      {row("Theatre", `${booking.show.theatre.name}, ${booking.show.theatre.city}`)}
      {row("When", `${formatLongDay(booking.show.starts_at)}, ${formatTime(booking.show.starts_at)}`)}
      {row(
        `${booking.seats.length} ${booking.seats.length === 1 ? "seat" : "seats"}`,
        <span className="text-brand-300">{booking.seats.join(", ")}</span>,
      )}
      {row("Name", booking.customer_name)}
      {row("Mobile", booking.phone)}
    </dl>
  );
}
