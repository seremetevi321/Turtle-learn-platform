export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 px-6 pt-8 pb-5 md:px-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight md:text-[2rem]">
          {title}
        </h1>
        {subtitle && <p className="mt-1.5 text-[0.95rem] text-text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
