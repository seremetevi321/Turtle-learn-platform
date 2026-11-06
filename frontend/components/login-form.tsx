"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Field } from "@/components/field";
import { Logo } from "@/components/logo";
import { authApi } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";

const schema = z.object({
  email: z.string().email("Некорректный email"),
  password: z.string().min(1, "Введите пароль"),
});

type FormValues = z.infer<typeof schema>;

export function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const setSession = useAuthStore((s) => s.setSession);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      const data = await authApi.login(values);
      setSession(data);
      router.push(
        data.user.role === "ADMIN"
          ? "/admin"
          : data.user.role === "TEACHER"
            ? "/teacher/dashboard"
            : "/student/dashboard",
      );
    } catch {
      setServerError("Неверный email или пароль");
    }
  }

  return (
    <div className="w-full max-w-md">
      <Link href="/" className="inline-flex">
        <Logo height={54} />
      </Link>
      <h1 className="mt-7 font-display text-[1.75rem] font-extrabold">С возвращением</h1>
      <p className="mt-1 text-sm text-text-muted">Войдите, чтобы продолжить занятия.</p>

      <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <Field
          label="Email"
          id="email"
          type="email"
          {...register("email")}
          error={errors.email?.message}
        />
        <Field
          label="Пароль"
          id="password"
          type="password"
          {...register("password")}
          error={errors.password?.message}
        />
        <div className="-mt-1 text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Забыли пароль?
          </Link>
        </div>

        {serverError && <p className="text-sm text-danger">{serverError}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-xl bg-primary py-3.5 font-semibold text-white shadow-[0_8px_20px_-10px_var(--pen-blue)] transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {isSubmitting ? "Входим…" : "Войти"}
        </button>
      </form>

      <p className="mt-6 text-sm text-text-muted">
        Ещё нет аккаунта?{" "}
        <Link href="/register" className="font-semibold text-primary">
          Зарегистрироваться
        </Link>
      </p>
    </div>
  );
}
