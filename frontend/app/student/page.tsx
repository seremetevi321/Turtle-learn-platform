import { redirect } from "next/navigation";

/** Адрес кабинета без раздела ведёт на главную страницу кабинета */
export default function StudentIndex() {
  redirect("/student/dashboard");
}
