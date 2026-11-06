import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConversationType, LinkStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Перенос переписки из старой модели («сообщение висит на паре») в беседы.
 *
 * Перенос сделан при старте приложения, а не миграцией: он появился, когда
 * схема ещё обновлялась через `prisma db push`, который данные не переносит.
 * На базах, где перенос уже прошёл, ему просто нечего делать:
 * 1) каждой паре без беседы создаётся личный диалог с обоими участниками;
 * 2) сообщения без беседы привязываются к диалогу своей пары, а автор
 *    восстанавливается по роли (в паре ровно один учитель и один ученик).
 *
 * Шаги идемпотентны: при следующих стартах им просто нечего делать.
 * Ошибка переноса не роняет приложение — новые беседы всё равно работают.
 */
@Injectable()
export class ChatBackfillService implements OnApplicationBootstrap {
  private readonly logger = new Logger('ChatBackfill');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      const conversations = await this.createMissingDirectConversations();
      const messages = await this.attachOrphanMessages();
      if (conversations || messages) {
        this.logger.log(
          `Перенесено в беседы: диалогов — ${conversations}, сообщений — ${messages}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Перенос переписки не удался: ${(error as Error).message}`,
      );
    }
  }

  private async createMissingDirectConversations() {
    const links = await this.prisma.teacherStudentLink.findMany({
      where: { conversation: null },
      include: {
        teacher: { select: { userId: true } },
        student: { select: { userId: true } },
        chatMessages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
      },
    });

    const now = new Date();
    for (const link of links) {
      const archived = link.status === LinkStatus.ARCHIVED;
      // Историю не делаем «непрочитанной» задним числом
      const readAt = now;
      // Как при живой архивации: ученик из диалога архивной пары вышел,
      // преподаватель остаётся и может читать историю (писать — нет)
      const studentLeftAt = archived ? (link.archivedAt ?? now) : null;

      await this.prisma.conversation.create({
        data: {
          type: ConversationType.DIRECT,
          teacherId: link.teacherId,
          linkId: link.id,
          lastMessageAt: link.chatMessages[0]?.createdAt ?? link.createdAt,
          members: {
            create: [
              {
                userId: link.teacher.userId,
                role: Role.TEACHER,
                lastReadAt: readAt,
              },
              ...(link.student.userId
                ? [
                    {
                      userId: link.student.userId,
                      role: Role.STUDENT,
                      lastReadAt: readAt,
                      leftAt: studentLeftAt,
                    },
                  ]
                : []),
            ],
          },
        },
      });
    }
    return links.length;
  }

  /** Одним UPDATE … FROM: перенос не должен занимать минуты на длинной истории */
  private attachOrphanMessages() {
    return this.prisma.$executeRaw`
      UPDATE "ChatMessage" AS m
      SET "conversationId" = c.id,
          "senderUserId" = CASE
            WHEN m."senderRole" = 'TEACHER' THEN tp."userId"
            ELSE sp."userId"
          END
      FROM "Conversation" AS c
      JOIN "TeacherStudentLink" AS l ON l.id = c."linkId"
      JOIN "TeacherProfile" AS tp ON tp.id = l."teacherId"
      JOIN "StudentProfile" AS sp ON sp.id = l."studentId"
      WHERE m."conversationId" IS NULL
        AND m."linkId" = c."linkId"
    `;
  }
}
