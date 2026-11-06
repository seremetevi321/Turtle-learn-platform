import { BoardSyncService } from './board-sync.service';
import type { PrismaService } from '../prisma/prisma.service';

const el = (id: string, version: number, extra: object = {}) => ({
  id,
  type: 'freedraw',
  version,
  versionNonce: 1,
  ...extra,
});

function fakePrisma(initial: unknown[] = []) {
  const stored = { elements: initial as unknown[], files: {} };
  const update = jest.fn(({ data }: { data: typeof stored }) => {
    Object.assign(stored, data);
    return Promise.resolve();
  });
  const findUniqueOrThrow = jest.fn(() => Promise.resolve({ ...stored }));
  const prisma = { board: { update, findUniqueOrThrow } };
  return { prisma: prisma as unknown as PrismaService, stored, update };
}

describe('BoardSyncService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('принимает только более новые версии', async () => {
    const { prisma } = fakePrisma([el('a', 3)]);
    const sync = new BoardSyncService(prisma);
    const accepted = await sync.apply('b1', [
      el('a', 2),
      el('a', 4),
      el('c', 1),
    ]);
    expect(accepted.map((e) => `${e.id}${e.version}`)).toEqual(['a4', 'c1']);
    const snap = await sync.snapshot('b1');
    expect(snap.elements).toHaveLength(2);
  });

  it('пишет в базу с задержкой и одним запросом', async () => {
    const { prisma, update } = fakePrisma();
    const sync = new BoardSyncService(prisma);
    await sync.apply('b1', [el('a', 1)]);
    await sync.apply('b1', [el('a', 2)]);
    expect(update).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('при выгрузке сохраняет и вычищает удалённые элементы', async () => {
    const { prisma, stored } = fakePrisma();
    const sync = new BoardSyncService(prisma);
    await sync.apply('b1', [el('a', 1), el('b', 1, { isDeleted: true })]);
    await sync.release('b1');
    expect((stored.elements as { id: string }[]).map((e) => e.id)).toEqual([
      'a',
    ]);
  });

  it('отбрасывает мусор и встраиваемые страницы', async () => {
    const { prisma } = fakePrisma();
    const sync = new BoardSyncService(prisma);
    const accepted = await sync.apply('b1', [
      null,
      { id: 'x' },
      el('e', 1, { type: 'iframe' }),
      el('ok', 1),
    ]);
    expect(accepted.map((e) => e.id)).toEqual(['ok']);
  });
});
