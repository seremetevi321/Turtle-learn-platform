"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { useAuthStore } from "@/lib/store";

export function AppProviders({ children }: { children: React.ReactNode }) {
  // При смене пользователя старые запросы и локальные черновики
  // остаются в размонтированном дереве, даже если сеть ответит позже.
  const owner = useAuthStore((s) => s.user?.id);
  return <SessionQueries key={owner ?? "guest"}>{children}</SessionQueries>;
}

function SessionQueries({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000 },
        },
      }),
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
