"use client";

import { PageHeader } from "@/components/page-header";
import { ChatView } from "@/components/chat-view";

export default function StudentChatsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Чаты" subtitle="Переписка с преподавателями и группы занятий." />
      <ChatView myRole="STUDENT" emptyHint="Пока нет преподавателя для переписки." />
    </div>
  );
}
