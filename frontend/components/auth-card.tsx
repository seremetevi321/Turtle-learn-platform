import Link from "next/link";
import { Logo } from "@/components/logo";

/** Рамка страниц входа: логотип, заголовок, подзаголовок и содержимое */
export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-md">
        <Link href="/" className="inline-flex">
          <Logo height={54} />
        </Link>
        <h1 className="mt-7 font-display text-[1.75rem] font-extrabold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
