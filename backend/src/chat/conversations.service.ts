import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConversationType, LinkStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { ChatRealtimeService } from './chat-realtime.service';
import { signUploadUrl } from '../uploads/signed-url';

/** Больше — это уже не группа занятий, а рассылка */
export const MAX_GROUP_MEMBERS = 50;
const PAGE_SIZE = 50;

/** Сколько данных об отправителе нужно, чтобы подписать сообщение */
const SENDER_SELECT = {
  id: true,
  role: true,
  teacherProfile: { select: { fullName: true } },
  studentProfile: { select: { fullName: true } },
} satisfies Prisma.UserSelect;

type SenderRow = Prisma.UserGetPayload<{ select: typeof SENDER_SELECT }>;

function displayName(user: SenderRow | null): string {
  return (
    user?.teacherProfile?.fullName ??
    user?.studentProfile?.fullName ??
    'Участник'
  );
}

/** Сообщение в том виде, в каком его получает клиент */
export interface MessageView {
  id: string;
  conversationId: string;
  text: string | null;
  attachmentUrl: string | null;
  createdAt: Date;
  senderUserId: string | null;
  senderRole: Role;
  senderName: string;
}

/**
 * Беседы: личные диалоги пары и группы преподавателя.
 *
 * Правила доступа держатся в одном месте:
 * - читать и писать может только активный участник (leftAt = null);
 * - в личный диалог архивной пары писать нельзя;
 * - группу ведёт только её преподаватель, и в ней могут быть только его
 *   ученики с активной связью — чужого ребёнка в группу не добавить.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly realtime: ChatRealtimeService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  // ─── Список и доступ ─────────────────────────────────────────────

  async listForUser(user: JwtPayload) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId: user.sub, leftAt: null },
      include: {
        conversation: {
          include: {
            link: { select: { status: true } },
            // Все участники, включая вышедших: у архивного личного диалога
            // ученик уже вышел, но заголовком должно остаться его имя
            members: { include: { user: { select: SENDER_SELECT } } },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: { sender: { select: SENDER_SELECT } },
            },
          },
        },
      },
      orderBy: { conversation: { lastMessageAt: 'desc' } },
    });

    const unread = await this.unreadByConversation(user.sub);

    return memberships.map(({ conversation: c }) => {
      const active = c.members.filter((m) => !m.leftAt);
      const others = c.members.filter((m) => m.userId !== user.sub);
      const last = c.messages[0];
      return {
        id: c.id,
        type: c.type,
        linkId: c.linkId,
        // У личного диалога названия нет — показываем собеседника
        title:
          c.type === ConversationType.GROUP
            ? (c.title ?? 'Группа')
            : displayName(others[0]?.user ?? null),
        members: active.map((m) => ({
          userId: m.userId,
          role: m.role,
          name: displayName(m.user),
        })),
        lastMessage: last
          ? {
              text: last.text,
              hasAttachment: !!last.attachmentUrl,
              senderName: displayName(last.sender),
              mine: last.senderUserId === user.sub,
              createdAt: last.createdAt,
            }
          : null,
        lastMessageAt: c.lastMessageAt,
        unreadCount: unread.get(c.id) ?? 0,
        canWrite: this.canWrite(c),
        /** Управлять группой (название, состав) может только её преподаватель */
        canManage:
          c.type === ConversationType.GROUP && user.role === Role.TEACHER,
      };
    });
  }

  /** Непрочитанные по беседам — одним запросом, а не по запросу на беседу */
  private async unreadByConversation(userId: string) {
    const rows = await this.prisma.$queryRaw<{ id: string; unread: number }[]>`
      SELECT m."conversationId" AS id, COUNT(*)::int AS unread
      FROM "ChatMessage" m
      JOIN "ConversationMember" cm
        ON cm."conversationId" = m."conversationId"
       AND cm."userId" = ${userId}
       AND cm."leftAt" IS NULL
      WHERE m."senderUserId" IS DISTINCT FROM ${userId}
        AND m."createdAt" > COALESCE(cm."lastReadAt", cm."joinedAt")
      GROUP BY m."conversationId"
    `;
    return new Map(rows.map((r) => [r.id, r.unread]));
  }

  /** Сумма непрочитанных — для счётчика у пункта «Чаты» в меню */
  async unreadTotal(userId: string) {
    const byConversation = await this.unreadByConversation(userId);
    let total = 0;
    for (const value of byConversation.values()) total += value;
    return { total, byConversation: Object.fromEntries(byConversation) };
  }

  private canWrite(c: {
    type: ConversationType;
    link: { status: LinkStatus } | null;
  }) {
    if (c.type === ConversationType.DIRECT) {
      return c.link?.status === LinkStatus.ACTIVE;
    }
    return true;
  }

  /**
   * Активное членство или 403. Используется и REST, и сокетами —
   * правило одно, где бы ни пришёл запрос.
   */
  async assertMember(
    conversationId: string,
    userId: string,
    { write = false } = {},
  ) {
    const member = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      include: {
        conversation: { include: { link: { select: { status: true } } } },
      },
    });
    if (!member || member.leftAt) {
      throw new ForbiddenException('Вы не участник этой беседы');
    }
    if (write && !this.canWrite(member.conversation)) {
      throw new ForbiddenException(
        'Занятия с этим учеником завершены — переписка доступна только для чтения',
      );
    }
    return member;
  }

  // ─── Сообщения ───────────────────────────────────────────────────

  /**
   * История страницами, от новых к старым. Раньше отдавалась вся переписка
   * целиком при каждом открытии — на длинной истории это секунды ожидания.
   */
  async messages(
    conversationId: string,
    user: JwtPayload,
    before?: string,
    limit = PAGE_SIZE,
  ) {
    await this.assertMember(conversationId, user.sub);
    const take = Math.min(Math.max(limit, 1), 100);

    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      include: { sender: { select: SENDER_SELECT } },
    });

    const hasMore = rows.length > take;
    const page = rows.slice(0, take).reverse();
    return {
      messages: page.map((m) => this.toView(m)),
      // Курсор — самое старое сообщение страницы: следующая страница — до него
      nextCursor: hasMore ? page[0].id : null,
    };
  }

  async saveMessage(
    conversationId: string,
    sender: JwtPayload,
    payload: { text?: string; attachmentUrl?: string },
  ): Promise<MessageView> {
    await this.assertMember(conversationId, sender.sub, { write: true });

    const text = payload.text?.trim() || null;
    const attachmentUrl = payload.attachmentUrl || null;
    if (!text && !attachmentUrl) {
      throw new BadRequestException('Пустое сообщение');
    }
    await this.uploads.assertOwned(sender.sub, [attachmentUrl]);

    const now = new Date();
    const [message] = await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: {
          conversationId,
          senderUserId: sender.sub,
          senderRole: sender.role,
          text,
          attachmentUrl,
          createdAt: now,
        },
        include: { sender: { select: SENDER_SELECT } },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      }),
      // Своё сообщение — прочитано: иначе оно считалось бы непрочитанным
      // у автора на других устройствах
      this.prisma.conversationMember.update({
        where: {
          conversationId_userId: { conversationId, userId: sender.sub },
        },
        data: { lastReadAt: now },
      }),
    ]);
    return this.toView(message);
  }

  async markRead(conversationId: string, userId: string) {
    await this.assertMember(conversationId, userId);
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: new Date() },
    });
    return { ok: true };
  }

  /** Активные участники — кому разослать «в беседе новое» */
  async activeMemberIds(conversationId: string) {
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  private toView(m: {
    id: string;
    conversationId: string | null;
    text: string | null;
    attachmentUrl: string | null;
    createdAt: Date;
    senderUserId: string | null;
    senderRole: Role;
    sender: SenderRow | null;
  }): MessageView {
    return {
      id: m.id,
      conversationId: m.conversationId as string,
      text: m.text,
      // Через сокет ответ не проходит HTTP-перехватчик, поэтому подписываем здесь
      attachmentUrl: m.attachmentUrl ? signUploadUrl(m.attachmentUrl) : null,
      createdAt: m.createdAt,
      senderUserId: m.senderUserId,
      senderRole: m.senderRole,
      senderName: displayName(m.sender),
    };
  }

  // ─── Личные диалоги (жизненный цикл связи) ──────────────────────

  /** Личный чат появляется вместе со связью — в той же транзакции */
  async createDirectForLink(tx: Prisma.TransactionClient, linkId: string) {
    const link = await tx.teacherStudentLink.findUniqueOrThrow({
      where: { id: linkId },
      include: {
        teacher: { select: { userId: true } },
        student: { select: { userId: true } },
      },
    });

    const members: Prisma.ConversationMemberCreateWithoutConversationInput[] = [
      { user: { connect: { id: link.teacher.userId } }, role: Role.TEACHER },
    ];
    // Ребёнок может быть заведён без своего логина — тогда в чате его нет
    if (link.student.userId) {
      members.push({
        user: { connect: { id: link.student.userId } },
        role: Role.STUDENT,
      });
    }

    return tx.conversation.create({
      data: {
        type: ConversationType.DIRECT,
        teacherId: link.teacherId,
        linkId,
        members: { create: members },
      },
    });
  }

  /**
   * Связь архивирована: ученик выходит из личного диалога и из всех групп
   * этого преподавателя. Преподаватель в личном диалоге остаётся — но писать
   * туда уже нельзя (canWrite проверяет статус связи).
   */
  async removeStudentFromTeacher(teacherId: string, studentUserId: string) {
    const memberships = await this.prisma.conversationMember.findMany({
      where: {
        userId: studentUserId,
        leftAt: null,
        conversation: { teacherId },
      },
      select: { conversationId: true },
    });
    if (memberships.length === 0) return;

    await this.prisma.conversationMember.updateMany({
      where: {
        userId: studentUserId,
        conversationId: { in: memberships.map((m) => m.conversationId) },
      },
      data: { leftAt: new Date() },
    });
    for (const { conversationId } of memberships) {
      this.realtime.evict(studentUserId, conversationId);
    }
  }

  // ─── Группы ──────────────────────────────────────────────────────

  /**
   * Пользователи-ученики по id связей преподавателя. Только активные связи
   * этого преподавателя — так в группу нельзя добавить чужого ребёнка или
   * ушедшего ученика, даже зная id.
   */
  private async studentUsersForLinks(teacherId: string, linkIds: string[]) {
    const unique = [...new Set(linkIds)];
    const links = await this.prisma.teacherStudentLink.findMany({
      where: { id: { in: unique }, teacherId, status: LinkStatus.ACTIVE },
      include: { student: { select: { userId: true, fullName: true } } },
    });
    if (links.length !== unique.length) {
      throw new BadRequestException(
        'Добавлять в группу можно только своих учеников с активными занятиями',
      );
    }
    const withoutLogin = links.filter((l) => !l.student.userId);
    if (withoutLogin.length) {
      throw new BadRequestException(
        `У ученика ${withoutLogin[0].student.fullName} нет своего входа — его нельзя добавить в чат`,
      );
    }
    return links.map((l) => l.student.userId as string);
  }

  private async assertGroupOwner(
    conversationId: string,
    teacherUserId: string,
  ) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUserId);
    const group = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
    });
    if (!group || group.type !== ConversationType.GROUP) {
      throw new NotFoundException('Группа не найдена');
    }
    if (group.teacherId !== teacherId) {
      throw new ForbiddenException(
        'Управлять группой может только её преподаватель',
      );
    }
    return { group, teacherId };
  }

  async createGroup(teacherUser: JwtPayload, title: string, linkIds: string[]) {
    const teacherId = await this.profiles.getTeacherProfileId(teacherUser.sub);
    const studentUserIds = await this.studentUsersForLinks(teacherId, linkIds);
    if (studentUserIds.length + 1 > MAX_GROUP_MEMBERS) {
      throw new BadRequestException(
        `В группе может быть до ${MAX_GROUP_MEMBERS} участников`,
      );
    }

    const group = await this.prisma.conversation.create({
      data: {
        type: ConversationType.GROUP,
        teacherId,
        title: title.trim(),
        members: {
          create: [
            {
              userId: teacherUser.sub,
              role: Role.TEACHER,
              lastReadAt: new Date(),
            },
            ...studentUserIds.map((userId) => ({ userId, role: Role.STUDENT })),
          ],
        },
      },
    });

    // Новая группа появляется в списке у всех участников без перезагрузки
    for (const userId of [teacherUser.sub, ...studentUserIds]) {
      this.realtime.toUser(userId, 'conversation:updated', {
        conversationId: group.id,
      });
    }
    return group;
  }

  async renameGroup(
    teacherUser: JwtPayload,
    conversationId: string,
    title: string,
  ) {
    await this.assertGroupOwner(conversationId, teacherUser.sub);
    const group = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { title: title.trim() },
    });
    for (const userId of await this.activeMemberIds(conversationId)) {
      this.realtime.toUser(userId, 'conversation:updated', { conversationId });
    }
    return group;
  }

  async addMembers(
    teacherUser: JwtPayload,
    conversationId: string,
    linkIds: string[],
  ) {
    const { teacherId } = await this.assertGroupOwner(
      conversationId,
      teacherUser.sub,
    );
    const studentUserIds = await this.studentUsersForLinks(teacherId, linkIds);

    const active = await this.activeMemberIds(conversationId);
    const fresh = studentUserIds.filter((id) => !active.includes(id));
    if (active.length + fresh.length > MAX_GROUP_MEMBERS) {
      throw new BadRequestException(
        `В группе может быть до ${MAX_GROUP_MEMBERS} участников`,
      );
    }

    // Вышедший раньше возвращается в ту же запись: upsert снимает leftAt
    await this.prisma.$transaction(
      fresh.map((userId) =>
        this.prisma.conversationMember.upsert({
          where: { conversationId_userId: { conversationId, userId } },
          create: { conversationId, userId, role: Role.STUDENT },
          update: { leftAt: null, joinedAt: new Date(), lastReadAt: null },
        }),
      ),
    );

    for (const userId of [...active, ...fresh]) {
      this.realtime.toUser(userId, 'conversation:updated', { conversationId });
    }
    return { added: fresh.length };
  }

  async removeMember(
    teacherUser: JwtPayload,
    conversationId: string,
    userId: string,
  ) {
    await this.assertGroupOwner(conversationId, teacherUser.sub);
    if (userId === teacherUser.sub) {
      throw new BadRequestException(
        'Преподаватель не может выйти из своей группы — её можно удалить',
      );
    }
    const result = await this.prisma.conversationMember.updateMany({
      where: { conversationId, userId, leftAt: null },
      data: { leftAt: new Date() },
    });
    if (result.count === 0)
      throw new NotFoundException('Такого участника в группе нет');

    this.realtime.evict(userId, conversationId);
    for (const memberId of await this.activeMemberIds(conversationId)) {
      this.realtime.toUser(memberId, 'conversation:updated', {
        conversationId,
      });
    }
    return { removed: true };
  }

  async deleteGroup(teacherUser: JwtPayload, conversationId: string) {
    await this.assertGroupOwner(conversationId, teacherUser.sub);
    const members = await this.activeMemberIds(conversationId);
    // Сообщения и участники удаляются каскадом
    await this.prisma.conversation.delete({ where: { id: conversationId } });
    for (const userId of members) this.realtime.evict(userId, conversationId);
    return { deleted: true };
  }
}
