import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { TrainingBuilder } from "@/components/training-builder";
export default function Page() {
  return (
    <>
      <PageHeader
        title="Новая тренировка"
        action={
          <Link className="text-primary text-sm font-semibold" href="/teacher/trainings">
            Выданные тренировки →
          </Link>
        }
      />
      <div className="px-4 md:px-10 pb-10 max-w-5xl">
        <TrainingBuilder />
      </div>
    </>
  );
}
