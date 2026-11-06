"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { boardsApi } from "@/lib/board";
import { apiError } from "@/lib/bank";

/** Ссылка «Доска» у занятия: открывает тетрадь пары, заводя её при первом входе */
export default function PairBoardPage({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = use(params);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    boardsApi
      .main(linkId)
      .then((b) => router.replace(`/board/${b.id}`))
      .catch((e: unknown) => setError(apiError(e, "Не удалось открыть доску")));
  }, [linkId, router]);

  return (
    <p className={`grid h-dvh place-items-center px-6 text-center text-sm ${error ? "text-danger" : "text-text-muted"}`}>
      {error ?? "Открываем тетрадь…"}
    </p>
  );
}
