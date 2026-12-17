export default function Loading() {
  return (
    <div role="status" className="p-5 md:p-8 motion-safe:animate-pulse">
      <span className="sr-only">Загружаем кабинет</span>
      <div className="rounded-full h-7 bg-surface-muted w-48 mb-6" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="sheet h-36" />
        <div className="sheet h-36" />
      </div>
    </div>
  );
}
