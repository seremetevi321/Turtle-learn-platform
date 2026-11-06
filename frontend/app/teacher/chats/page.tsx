"use client";

import { PageHeader } from "@/components/page-header";
import { ChatView } from "@/components/chat-view";

export default function TeacherChatsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Чаты" subtitle="Личная переписка с учениками и групповые чаты." />
      <ChatView
        myRole="TEACHER"
        emptyHint="Пока нет учеников для переписки — выдайте код приглашения на странице «Ученики»."
      />
    </div>
  );
}
