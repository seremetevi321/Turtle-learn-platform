import type { Metadata } from "next";
import "./globals.css";
import { AppProviders } from "./providers";

export const metadata: Metadata = {
  title: "TurtleLearn — платформа для занятий с репетиторами",
  description:
    "Расписание, домашние задания, прогресс и общая библиотека материалов для учеников и их репетиторов.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: скрипт ниже дописывает класс `dark` на <html>
    // ещё до гидратации, поэтому разметка сервера и клиента тут заведомо
    // различаются — это ожидаемо и касается только одного атрибута.
    <html
      lang="ru"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        {/* Синхронно применяем тему до отрисовки, чтобы не было мигания светлой темой */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if (localStorage.getItem('tutor-platform-theme') === 'dark') {
                  document.documentElement.classList.add('dark');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
