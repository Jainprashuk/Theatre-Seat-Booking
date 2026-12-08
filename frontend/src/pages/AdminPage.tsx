import { useEffect, useRef, useState, type FormEvent } from "react";

import { ApiError } from "../api/client";
import { useAdminShows, useCreateShow, useDeleteShow, useTheatres } from "../api/queries";
import type { AdminShow } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState, ErrorState, Spinner } from "../components/States";
import { useToast } from "../components/Toast";
import { dateKey, formatDay, formatDuration, formatTime } from "../lib/format";
import { useTitle } from "../lib/useTitle";

/**
 * Open admin page (login is out of scope for this assignment): schedule shows
 * and see how full upcoming shows are.
 */
export function AdminPage() {
  const [theatreFilter, setTheatreFilter] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<number | null>(null);
  useTitle("Admin");

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-2 text-stone-400">Schedule shows and keep an eye on bookings.</p>
        </div>
        <p className="rounded-full border border-stone-800 px-3 py-1 text-xs text-stone-500">
          Open page · no login in this demo
        </p>
      </div>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[360px_1fr]">
        <CreateShowForm onCreated={setHighlight} />
        <ShowList theatreFilter={theatreFilter} onFilter={setTheatreFilter} highlight={highlight} />
      </div>
    </section>
  );
}

// ---- Create ---------------------------------------------------------------------

const todayIst = () => dateKey(new Date().toISOString());

interface FormState {
  theatreId: string;
  movieTitle: string;
  date: string;
  time: string;
  duration: string;
}

type Errors = Partial<Record<keyof FormState | "form", string>>;

function validate(f: FormState): Errors {
  const errors: Errors = {};
  if (!f.theatreId) errors.theatreId = "Pick a theatre.";
  if (!f.movieTitle.trim()) errors.movieTitle = "Enter the movie name.";
  if (!f.date) errors.date = "Pick a date.";
  if (!f.time) errors.time = "Pick a start time.";
  const minutes = Number(f.duration);
  if (!Number.isInteger(minutes) || minutes < 30 || minutes > 300)
    errors.duration = "Duration must be 30 to 300 minutes.";
  return errors;
}

function CreateShowForm({ onCreated }: { onCreated: (showId: number) => void }) {
  const theatres = useTheatres();
  const create = useCreateShow();
  const toast = useToast();
  const [form, setForm] = useState<FormState>({ theatreId: "", movieTitle: "", date: todayIst(), time: "", duration: "120" });
  const [errors, setErrors] = useState<Errors>({});

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => {
    setForm({ ...form, [key]: e.target.value });
    setErrors({ ...errors, [key]: undefined, form: undefined });
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    create.mutate(
      {
        theatreId: Number(form.theatreId),
        movieTitle: form.movieTitle.trim(),
        startsAt: `${form.date}T${form.time}`,
        durationMinutes: Number(form.duration),
      },
      {
        onSuccess: (show) => {
          toast(`Scheduled ${show.movie_title} on ${formatDay(show.starts_at)} at ${formatTime(show.starts_at)}.`, "success");
          onCreated(show.id);
          setForm({ ...form, movieTitle: "", time: "" });
        },
        onError: (error) => {
          if (!(error instanceof ApiError)) return setErrors({ form: "Something went wrong. Please try again." });
          // Put the server's message next to the field it is about.
          if (error.code === "SHOW_OVERLAP" || error.code === "SHOW_IN_PAST") setErrors({ time: error.message });
          else setErrors({ form: error.message });
        },
      },
    );
  }

  const field =
    "mt-1.5 w-full rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 text-stone-100 placeholder:text-stone-600 focus:border-brand-400 focus:outline-none [color-scheme:dark]";
  const err = (key: keyof Errors) =>
    errors[key] && (
      <p className="mt-1.5 text-xs text-red-400" role={key === "time" || key === "form" ? "alert" : undefined}>
        {errors[key]}
      </p>
    );

  return (
    <form
      onSubmit={submit}
      noValidate
      className="rounded-2xl border border-stone-800 bg-stone-900/60 p-5 lg:sticky lg:top-20"
    >
      <h2 className="text-lg font-semibold">Schedule a show</h2>
      <p className="mt-1 text-sm text-stone-400">Times are India Standard Time. One screen per theatre, so shows cannot overlap.</p>

      <label className="mt-5 block text-sm font-medium text-stone-300">
        Theatre
        <select className={field} value={form.theatreId} onChange={set("theatreId")} aria-invalid={!!errors.theatreId}>
          <option value="">{theatres.isPending ? "Loading…" : "Choose a theatre"}</option>
          {theatres.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}, {t.city}
            </option>
          ))}
        </select>
      </label>
      {err("theatreId")}

      <label className="mt-4 block text-sm font-medium text-stone-300">
        Movie
        <input
          className={field}
          value={form.movieTitle}
          onChange={set("movieTitle")}
          maxLength={200}
          placeholder="Movie name"
          aria-invalid={!!errors.movieTitle}
        />
      </label>
      {err("movieTitle")}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-stone-300">
          Date
          <input type="date" className={field} value={form.date} min={todayIst()} onChange={set("date")} aria-invalid={!!errors.date} />
        </label>
        <label className="block text-sm font-medium text-stone-300">
          Start time
          <input type="time" className={field} value={form.time} onChange={set("time")} aria-invalid={!!errors.time} />
        </label>
      </div>
      {err("date")}
      {err("time")}

      <label className="mt-4 block text-sm font-medium text-stone-300">
        Duration (minutes)
        <input
          type="number"
          className={field}
          value={form.duration}
          min={30}
          max={300}
          step={5}
          onChange={set("duration")}
          aria-invalid={!!errors.duration}
        />
      </label>
      {err("duration")}
      {err("form")}

      <button
        disabled={create.isPending}
        className="mt-6 w-full rounded-xl bg-brand-500 px-4 py-3 text-sm font-semibold text-stone-950 hover:bg-brand-400 disabled:opacity-60"
      >
        {create.isPending ? "Scheduling…" : "Schedule show"}
      </button>
    </form>
  );
}

// ---- List -----------------------------------------------------------------------

function ShowList({
  theatreFilter,
  onFilter,
  highlight,
}: {
  theatreFilter: number | null;
  onFilter: (id: number | null) => void;
  highlight: number | null;
}) {
  const theatres = useTheatres();
  const shows = useAdminShows(theatreFilter);

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 px-5 py-4">
        <h2 className="text-lg font-semibold">Upcoming shows</h2>
        <select
          aria-label="Filter by theatre"
          value={theatreFilter ?? ""}
          onChange={(e) => onFilter(e.target.value ? Number(e.target.value) : null)}
          className="rounded-lg border border-stone-700 bg-stone-950 px-3 py-1.5 text-sm [color-scheme:dark]"
        >
          <option value="">All theatres</option>
          {theatres.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {shows.isPending ? (
        <Spinner label="Loading shows" />
      ) : shows.isError ? (
        <div className="p-5">
          <ErrorState error={shows.error} onRetry={() => shows.refetch()} />
        </div>
      ) : shows.data.length === 0 ? (
        <div className="p-5">
          <EmptyState title="No upcoming shows">Schedule one with the form.</EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-stone-800/80">
          {shows.data.map((show) => (
            <ShowRow key={show.id} show={show} highlighted={show.id === highlight} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ShowRow({ show, highlighted }: { show: AdminShow; highlighted: boolean }) {
  const remove = useDeleteShow();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const bookedPct = (show.booked_seats / show.total_seats) * 100;
  const heldPct = (show.held_seats / show.total_seats) * 100;

  // A just-created show may be far down the list: bring it into view.
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlighted]);

  function doDelete() {
    remove.mutate(show.id, {
      onSuccess: () => toast(`Deleted ${show.movie_title} on ${formatDay(show.starts_at)}.`, "success"),
      onError: (e) => toast(e instanceof ApiError ? e.message : "Could not delete the show.", "error"),
      onSettled: () => setAsking(false),
    });
  }

  return (
    <li ref={rowRef} className={`grid gap-3 px-5 py-4 sm:grid-cols-[150px_1fr_170px_auto] sm:items-center ${highlighted ? "bg-brand-500/10" : ""}`}>
      <div>
        <p className="font-semibold tabular-nums">{formatTime(show.starts_at)}</p>
        <p className="text-xs text-stone-400">{formatDay(show.starts_at)}</p>
      </div>
      <div className="min-w-0">
        <p className="truncate font-medium">{show.movie_title}</p>
        <p className="truncate text-xs text-stone-400">
          {show.theatre.name} · {formatDuration(show.duration_minutes)}
        </p>
      </div>
      <div>
        <div
          className="flex h-1.5 overflow-hidden rounded-full bg-stone-800"
          role="img"
          aria-label={`${show.booked_seats} booked, ${show.held_seats} held, of ${show.total_seats} seats`}
        >
          <div className="bg-emerald-500" style={{ width: `${bookedPct}%` }} />
          <div className="bg-brand-500" style={{ width: `${heldPct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-stone-400">
          <span className="text-emerald-400">{show.booked_seats} booked</span>
          {show.held_seats > 0 && <span className="text-brand-300"> · {show.held_seats} held</span>} · {show.total_seats} seats
        </p>
      </div>
      <div className="sm:text-right">
        <button
          onClick={() => setAsking(true)}
          disabled={show.has_bookings}
          title={show.has_bookings ? "Shows with bookings cannot be deleted" : "Delete this show"}
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-400 hover:bg-red-950/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-stone-400"
        >
          Delete
        </button>
      </div>

      {asking && (
        <ConfirmDialog
          title="Delete this show?"
          confirmLabel="Delete show"
          danger
          busy={remove.isPending}
          onConfirm={doDelete}
          onClose={() => setAsking(false)}
        >
          {show.movie_title} at {show.theatre.name} on {formatDay(show.starts_at)}, {formatTime(show.starts_at)}. Nobody
          has booked it yet.
        </ConfirmDialog>
      )}
    </li>
  );
}
