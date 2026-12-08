import { NavLink, Outlet, ScrollRestoration } from "react-router";

const navLink = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${
    isActive ? "bg-stone-800 text-white" : "text-stone-400 hover:text-white"
  }`;

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* New page starts at the top; Back returns to where you were. */}
      <ScrollRestoration />
      <header className="sticky top-0 z-20 border-b border-stone-800/80 bg-stone-950/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-500 text-stone-950" aria-hidden>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <path d="M6 4h12a2 2 0 0 1 2 2v5H4V6a2 2 0 0 1 2-2Zm-3 9h18v4a1 1 0 0 1-1 1h-1v2h-2v-2H7v2H5v-2H4a1 1 0 0 1-1-1v-4Z" />
              </svg>
            </span>
            <span className="hidden sm:inline">Seatwise</span>
          </NavLink>
          <nav className="flex items-center gap-0.5 sm:gap-1">
            <NavLink to="/" end className={navLink}>
              Theatres
            </NavLink>
            <NavLink to="/bookings" className={navLink}>
              My bookings
            </NavLink>
            <NavLink to="/admin" className={navLink}>
              Admin
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-stone-900 py-6 text-center text-xs text-stone-500">
        Times shown in India Standard Time
      </footer>
    </div>
  );
}
