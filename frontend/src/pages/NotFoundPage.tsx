import { Link } from "react-router";

import { EmptyState } from "../components/States";
import { useTitle } from "../lib/useTitle";

export function NotFoundPage() {
  useTitle("Page not found");
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="text-brand-400 hover:underline">
        Back to theatres
      </Link>
    </EmptyState>
  );
}
