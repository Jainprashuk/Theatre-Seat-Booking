import { useMemo } from "react";

import type { Seat } from "../api/types";

interface Props {
  seats: Seat[];
  selected: Set<number>;
  onToggle: (seat: Seat) => void;
  disabled?: boolean;
}

const statusText = { available: "available", held: "being booked by someone else", booked: "booked" } as const;

/**
 * Rows of seat buttons, screen at the top, an aisle in the middle of each row.
 * The layout comes entirely from the seat rows the API returns, so every
 * theatre's own layout renders without per-theatre code.
 */
export function SeatMap({ seats, selected, onToggle, disabled = false }: Props) {
  const rows = useMemo(() => {
    const byRow = new Map<string, Seat[]>();
    for (const seat of seats) byRow.set(seat.row, [...(byRow.get(seat.row) ?? []), seat]);
    return [...byRow.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([row, list]) => [row, list.sort((a, b) => a.number - b.number)] as const);
  }, [seats]);

  return (
    <div className="overflow-x-auto pb-2">
      <div className="mx-auto w-max min-w-full px-1 sm:px-2">
        <Screen />
        <div className="mt-10 flex flex-col items-center gap-2">
          {rows.map(([row, rowSeats], index) => {
            const recliner = rowSeats[0].seat_type === "RECLINER";
            const firstRecliner = recliner && rows[index - 1]?.[1][0].seat_type !== "RECLINER";
            const aisleAfter = Math.ceil(rowSeats.length / 2);
            return (
              <div key={row} className={firstRecliner ? "mt-5" : undefined}>
                {firstRecliner && (
                  <p className="mb-2 text-center text-xs font-medium uppercase tracking-wider text-brand-300">
                    Recliners
                  </p>
                )}
                <div className="flex items-center gap-1 sm:gap-2">
                  <RowLabel row={row} />
                  {rowSeats.map((seat, i) => (
                    <div key={seat.id} className={`flex ${i === aisleAfter ? "ml-3 sm:ml-6" : ""}`}>
                      <SeatButton
                        seat={seat}
                        selected={selected.has(seat.id)}
                        disabled={disabled}
                        onToggle={onToggle}
                      />
                    </div>
                  ))}
                  <RowLabel row={row} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Screen() {
  return (
    <div className="mx-auto max-w-md" aria-hidden>
      <div className="h-2 rounded-[100%] bg-gradient-to-b from-brand-300/80 to-transparent shadow-[0_8px_30px_rgba(251,191,36,0.35)]" />
      <p className="mt-3 text-center text-[11px] font-medium uppercase tracking-[0.3em] text-stone-500">
        Screen this way
      </p>
    </div>
  );
}

function RowLabel({ row }: { row: string }) {
  return <span className="w-3 text-center text-[10px] font-medium text-stone-500 sm:w-5 sm:text-xs">{row}</span>;
}

function SeatButton({
  seat,
  selected,
  disabled,
  onToggle,
}: {
  seat: Seat;
  selected: boolean;
  disabled: boolean;
  onToggle: (seat: Seat) => void;
}) {
  const taken = seat.status !== "available";
  const recliner = seat.seat_type === "RECLINER";

  const look = selected
    ? "border-brand-400 bg-brand-500 text-stone-950 shadow-[0_0_12px_rgba(245,158,11,0.5)]"
    : seat.status === "booked"
      ? "border-stone-800 bg-stone-800 text-stone-600"
      : seat.status === "held"
        ? "seat-held border-amber-900/70 text-amber-700/80"
        : "border-stone-600 text-stone-400 hover:border-brand-400 hover:text-brand-300";

  return (
    <button
      type="button"
      onClick={() => onToggle(seat)}
      disabled={taken || disabled}
      aria-pressed={selected}
      aria-label={`Row ${seat.row} seat ${seat.number}${recliner ? ", recliner" : ""}, ${
        selected ? "selected" : statusText[seat.status]
      }`}
      title={`${seat.label}${taken ? ` · ${statusText[seat.status]}` : ""}`}
      className={`grid h-6 place-items-center rounded-t-lg rounded-b-sm border text-[9px] font-medium tabular-nums transition sm:h-8 sm:text-[11px] ${
        recliner ? "w-9 sm:w-12" : "w-6 sm:w-8"
      } ${look} disabled:cursor-not-allowed`}
    >
      {seat.status === "booked" && !selected ? "×" : seat.number}
    </button>
  );
}

export function SeatLegend() {
  const item = (cls: string, label: string, mark?: string) => (
    <li className="flex items-center gap-2">
      <span className={`grid h-5 w-5 place-items-center rounded-t-md rounded-b-sm border text-[10px] ${cls}`}>
        {mark}
      </span>
      {label}
    </li>
  );
  return (
    <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-stone-400">
      {item("border-stone-600", "Available")}
      {item("border-brand-400 bg-brand-500", "Selected")}
      {item("seat-held border-amber-900/70", "Being booked")}
      {item("border-stone-800 bg-stone-800 text-stone-600", "Booked", "×")}
    </ul>
  );
}
