import { Link } from "react-router";

import { useTheatres } from "../api/queries";
import { EmptyState, ErrorState, Spinner } from "../components/States";
import { useTitle } from "../lib/useTitle";

export function TheatresPage() {
  const theatres = useTheatres();
  useTitle("Pick a theatre");

  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight">Pick a theatre</h1>
      <p className="mt-2 text-stone-400">Choose where you want to watch, then pick a show and your seats.</p>

      <div className="mt-8">
        {theatres.isPending ? (
          <Spinner label="Loading theatres" />
        ) : theatres.isError ? (
          <ErrorState error={theatres.error} onRetry={() => theatres.refetch()} />
        ) : theatres.data.length === 0 ? (
          <EmptyState title="No theatres yet" />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {theatres.data.map((theatre) => (
              <li key={theatre.id}>
                <Link
                  to={`/theatres/${theatre.id}`}
                  className="group block h-full rounded-2xl border border-stone-800 bg-stone-900/60 p-5 transition hover:-translate-y-0.5 hover:border-brand-500/60 hover:bg-stone-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold group-hover:text-brand-300">{theatre.name}</h2>
                      <p className="mt-1 text-sm text-stone-400">{theatre.city}</p>
                    </div>
                    <span className="rounded-full bg-stone-800 px-2.5 py-1 text-xs text-stone-300">
                      {theatre.seat_count} seats
                    </span>
                  </div>
                  <p className="mt-6 text-sm font-medium text-brand-400">See shows →</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
