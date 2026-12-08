import { Link } from "react-router";

import { EmptyState } from "../components/States";

export function NotFoundPage() {
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="text-brand-400 hover:underline">
        Back to theatres
      </Link>
    </EmptyState>
  );
}
