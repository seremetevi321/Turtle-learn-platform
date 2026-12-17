import { apiError } from "@/lib/bank";
export function Retry({ retry }: { retry: () => unknown }) {
  return (
    <div role="alert" className="sheet flex items-center justify-between flex-wrap gap-2 p-3 text-sm">
      Не удалось загрузить данные.{" "}
      <button className="tool-button text-primary" type="button" onClick={() => void retry()}>
        Повторить
      </button>
    </div>
  );
}
export function Failure({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-sm text-danger my-2 w-full">
      {apiError(error, "Не удалось сохранить изменения. Проверьте соединение и попробуйте ещё раз.")}
    </p>
  ) : null;
}
