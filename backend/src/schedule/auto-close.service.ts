import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { lockKey } from '../common/advisory-lock';
import { completionSnapshot, PRICING_SELECT } from '../common/pricing';
import { PrismaService } from '../prisma/prisma.service';

const BATCH = 250;

@Injectable()
export class AutoCloseService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer?: NodeJS.Timeout;
  private running = false;
  private readonly logger = new Logger(AutoCloseService.name);
  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    await this.tick();
    this.timer = setInterval(() => void this.tick(), 30_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      // После простоя догоняем накопившиеся уроки небольшими транзакциями.
      for (let i = 0; i < 10; i++) {
        if ((await this.closeDue()) < BATCH) break;
      }
    } catch (error) {
      this.logger.error(
        'Не удалось закрыть занятия. Повтор через 30 секунд.',
        error instanceof Error ? error.message : '',
      );
    } finally {
      this.running = false;
    }
  }

  async closeDue() {
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, 'schedule:close-due');
      const now = new Date();
      const where = {
        status: 'SCHEDULED',
        autoClose: true,
        endAt: { lte: now },
        link: { status: 'ACTIVE' },
      } as const;
      const due = await tx.lesson.findMany({
        where,
        take: BATCH,
        orderBy: [{ endAt: 'asc' }, { id: 'asc' }],
        select: { id: true, link: { select: PRICING_SELECT } },
      });
      const groups = new Map<
        string,
        { prices: ReturnType<typeof completionSnapshot>; ids: string[] }
      >();
      for (const lesson of due) {
        const prices = completionSnapshot(lesson.link);
        const key = JSON.stringify(prices);
        const group = groups.get(key) ?? { prices, ids: [] };
        group.ids.push(lesson.id);
        groups.set(key, group);
      }
      let count = 0;
      for (const { prices, ids } of groups.values()) {
        // Повторная проверка не даёт закрыть урок, пока учитель меняет дату или отменяет его.
        const result = await tx.lesson.updateMany({
          where: { ...where, id: { in: ids } },
          data: { status: 'COMPLETED', autoCompletedAt: now, ...prices },
        });
        count += result.count;
      }
      return count;
    });
  }
}
