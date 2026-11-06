"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "./store";
import type { Role } from "./types";

export function useRequireRole(role: Role) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // zustand persist гидрируется асинхронно, поэтому на первом рендере user
    // может быть ещё null даже у залогиненного пользователя — ждём один тик.
    const timeout = setTimeout(() => {
      if (!user) {
        router.replace("/login");
      } else if (user.role !== role) {
        router.replace(
          user.role === "ADMIN" ? "/admin" : user.role === "TEACHER" ? "/teacher/dashboard" : "/student/dashboard",
        );
      } else {
        setReady(true);
      }
    }, 0);
    return () => clearTimeout(timeout);
  }, [user, role, router]);

  return ready;
}
