import { useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { useTheatreShows } from "../api/queries";
import type { ShowSummary } from "../api/types";
import { EmptyState, ErrorState, Spinner } from "../components/States";
import { dateKey, formatDuration, formatLongDay, formatTime, relativeDay } from "../lib/format";
import { useTitle } from "../lib/useTitle";
import { NotFoundPage } from "./NotFoundPage";

/** Below this share of free seats a show is "Filling fast". */
const FILLING_FAST_SHARE = 0.25;

export function TheatreShowsPage() {
  const theatreId = Number(useParams().theatreId);
  if (!Number.isInteger(theatreId) || theatreId < 1) return <NotFoundPage />;
  return <TheatreShows theatreId={theatreId} />;
}

function TheatreShows({ theatreId }: { theatreId: number }) {
  const shows = useTheatreShows(theatreId);
  useTitle(shows.data?.theatre.name);
  const [params, setParams] = useSearchParams();

  // Group the upcoming shows by their IST calendar day.
  const days = useMemo(() => {
    const byDay = new Map<string, ShowSummary[]>();
    for (const show of shows.data?.shows ?? []) {
      const key = dateKey(show.starts_at);
      byDay.set(key, [...(byDay.get(key) ?? []), show]);
    }
    return [...byDay.entries()];
  }, [shows.data]);

  if (shows.isPending) return <Spinner label="Loading shows" />;
  if (shows.isError) return <ErrorState error={shows.error} onRetry={() => shows.refetch()} />;

  const selectedKey = days.some(([key]) => key === params.get("date")) ? params.get("date")! : days[0]?.[0];
  const dayShows = days.find(([key]) => key === selectedKey)?.[1] ?? [];

  return (
    <section>
      <Link to="/" className="text-sm text-stone-400 hover:text-white">
        ← All theatres
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">{shows.data.theatre.name}</h1>
      <p className="mt-1 text-stone-400">{shows.data.theatre.city}</p>

      {days.length === 0 ? (
        <div className="mt-10">
          <EmptyState title="No upcoming shows">Check back later, or pick another theatre.</EmptyState>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Show date" className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-2">
            {days.map(([key, list]) => {
              const active = key === selectedKey;
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setParams({ date: key }, { replace: true })}
                  className={`shrink-0 rounded-xl border px-4 py-2 text-left transition ${
                    active
                      ? "border-brand-500 bg-brand-500 text-stone-950"
                      : "border-stone-800 bg-stone-900/60 text-stone-300 hover:border-stone-600"
                  }`}
                >
                  <span className="block text-sm font-semibold">{relativeDay(list[0].starts_at)}</span>
                  <span className={`block text-xs ${active ? "text-stone-800" : "text-stone-500"}`}>
                    {list.length} {list.length === 1 ? "show" : "shows"}
                  </span>
                </button>
              );
            })}
          </div>

          <h2 className="mt-8 text-sm font-medium uppercase tracking-wider text-stone-500">
            {formatLongDay(dayShows[0].starts_at)}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {dayShows.map((show) => (
              <li key={show.id}>
                <ShowCard show={show} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ShowCard({ show }: { show: ShowSummary }) {
  const full = show.available_seats === 0;
  const fillingFast = !full && show.available_seats / show.total_seats < FILLING_FAST_SHARE;

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-2xl font-semibold tabular-nums tracking-tight">{formatTime(show.starts_at)}</p>
        {full ? (
          <span className="rounded-full bg-red-950 px-2.5 py-1 text-xs font-medium text-red-300">Housefull</span>
        ) : fillingFast ? (
          <span className="rounded-full bg-brand-500/15 px-2.5 py-1 text-xs font-medium text-brand-300">
            Filling fast
          </span>
        ) : null}
      </div>
      <p className="mt-3 font-medium">{show.movie_title}</p>
      <p className="mt-1 text-sm text-stone-400">
        {formatDuration(show.duration_minutes)} · ends {formatTime(show.ends_at)}
      </p>
      <p className={`mt-4 text-sm ${full ? "text-stone-500" : "text-emerald-400"}`}>
        {full ? "No seats left" : `${show.available_seats} of ${show.total_seats} seats free`}
      </p>
    </>
  );

  const base = "block h-full rounded-2xl border p-5 transition";
  if (full) {
    return (
      <div aria-disabled className={`${base} cursor-not-allowed border-stone-900 bg-stone-950 opacity-60`}>
        {body}
      </div>
    );
  }
  return (
    <Link
      to={`/shows/${show.id}`}
      className={`${base} border-stone-800 bg-stone-900/60 hover:-translate-y-0.5 hover:border-brand-500/60 hover:bg-stone-900`}
    >
      {body}
    </Link>
  );
}
