import { PageHeader } from "@/components/page-header";
import { TrainingBuilder } from "@/components/training-builder";

export default function TeacherTrainingsPage() {
  return (
    <div>
      <PageHeader title="Тренировки" subtitle="Соберите вариант или повторите с учеником темы, в которых он ошибался." />
      <div className="px-4 pb-10 md:px-8">
        <TrainingBuilder />
      </div>
    </div>
  );
}
