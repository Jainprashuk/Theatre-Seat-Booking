import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";

import { ApiError } from "./api/client";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import "./index.css";
import { AdminPage } from "./pages/AdminPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { MyBookingsPage } from "./pages/MyBookingsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ShowPage } from "./pages/ShowPage";
import { TheatreShowsPage } from "./pages/TheatreShowsPage";
import { TheatresPage } from "./pages/TheatresPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Retry network blips, but not answers like 404 that will not change.
      retry: (failures, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 2,
    },
  },
});

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <TheatresPage /> },
      { path: "/theatres/:theatreId", element: <TheatreShowsPage /> },
      { path: "/shows/:showId", element: <ShowPage /> },
      { path: "/checkout/:bookingId", element: <CheckoutPage /> },
      { path: "/bookings", element: <MyBookingsPage /> },
      { path: "/admin", element: <AdminPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
