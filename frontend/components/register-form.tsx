"use client";

import { passwordFits, passwordTooLong } from "@/lib/password";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Field } from "@/components/field";
import { Logo } from "@/components/logo";
import { authApi } from "@/lib/endpoints";
import { useAuthStore } from "@/lib/store";
import type { Role } from "@/lib/types";

const schema = z.object({
  fullName: z.string().min(2, "Укажите имя и фамилию"),
  email: z.string().email("Некорректный email"),
  password: z.string().min(8, "Минимум 8 символов").refine(passwordFits, passwordTooLong),
  consent: z.literal(true, { message: "Без согласия зарегистрироваться нельзя" }),
});

type FormValues = z.infer<typeof schema>;

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRole: Role = searchParams.get("role") === "TEACHER" ? "TEACHER" : "STUDENT";
  const [role, setRole] = useState<Role>(initialRole);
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
      const data = await authApi.register({ ...values, role });
      setSession(data);
      router.push(role === "TEACHER" ? "/teacher/dashboard" : "/student/dashboard");
    } catch (err: unknown) {
      const response = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
      // Нет ответа вообще — сервер не запущен или браузер не пускает запрос
      // (CORS). Раньше это выглядело как непонятное «попробуйте ещё раз».
      const message = !response
        ? "Сервер не отвечает — проверьте интернет и попробуйте ещё раз"
        : response.status === 429
          ? "Слишком много попыток — подождите минуту и попробуйте снова"
          : (response.data?.message ?? "Не получилось зарегистрироваться. Попробуйте ещё раз.");
      setServerError(Array.isArray(message) ? message.join(", ") : message);
    }
  }

  return (
    <div className="w-full max-w-md">
      <Link href="/" className="inline-flex">
        <Logo height={54} />
      </Link>
      <h1 className="mt-7 font-display text-[1.75rem] font-extrabold">Создать аккаунт</h1>
      <p className="mt-1 text-sm text-text-muted">
        Роль нельзя будет сменить самостоятельно после регистрации.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl bg-surface-muted p-1">
        <button
          type="button"
          onClick={() => setRole("STUDENT")}
          className={`rounded-xl py-2.5 text-sm font-semibold transition-colors ${
            role === "STUDENT" ? "bg-surface shadow-sm text-primary" : "text-text-muted"
          }`}
        >
          Ученик / родитель
        </button>
        <button
          type="button"
          onClick={() => setRole("TEACHER")}
          className={`rounded-xl py-2.5 text-sm font-semibold transition-colors ${
            role === "TEACHER" ? "bg-surface shadow-sm text-primary" : "text-text-muted"
          }`}
        >
          Преподаватель
        </button>
      </div>

      <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <Field
          label="Имя и фамилия"
          id="fullName"
          {...register("fullName")}
          error={errors.fullName?.message}
        />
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

        <label className="flex items-start gap-2.5 text-sm text-foreground/80">
          <input
            type="checkbox"
            {...register("consent")}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--pen-blue)]"
          />
          <span>
            Согласен(на) на обработку персональных данных по{" "}
            <Link href="/privacy" target="_blank" className="font-semibold text-primary hover:underline">
              политике конфиденциальности
            </Link>
            {role === "STUDENT" && ". Если ученику нет 18 лет, регистрируйтесь вместе с родителем"}
          </span>
        </label>
        {errors.consent && <p className="-mt-2 text-sm text-danger">{errors.consent.message}</p>}

        {serverError && <p className="text-sm text-danger">{serverError}</p>}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-xl bg-primary py-3.5 font-semibold text-white shadow-[0_8px_20px_-10px_var(--pen-blue)] transition-colors hover:bg-primary-dark disabled:opacity-60"
        >
          {isSubmitting ? "Создаём аккаунт…" : "Зарегистрироваться"}
        </button>
      </form>

      <p className="mt-6 text-sm text-text-muted">
        Уже есть аккаунт?{" "}
        <Link href="/login" className="font-semibold text-primary">
          Войти
        </Link>
      </p>
    </div>
  );
}
