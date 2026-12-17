import { redirect } from "next/navigation";
import { WorkInbox } from "@/components/work-inbox";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ link?: string; bank?: string; focus?: string }>;
}) {
  const { link, bank, focus } = await searchParams;
  if (!focus && (link || bank === "1"))
    redirect("/teacher/homework/new" + (link ? "?link=" + encodeURIComponent(link) : ""));
  return <WorkInbox view="homework" />;
}
