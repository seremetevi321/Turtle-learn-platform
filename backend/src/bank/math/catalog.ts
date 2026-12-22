import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { writer, variants } from './factory';
import { basic } from './base';
import { profile } from './profile';
import { oge } from './oge';

export function mathBank() {
  const rows: Prisma.BankTaskCreateManyInput[] = [];
  for (let i = 0; i < variants; ++i) {
    oge(writer(rows, 'OGE_MATH', i), i);
    basic(writer(rows, 'EGE_MATH_BASE', i), i);
    profile(writer(rows, 'EGE_MATH_PROFILE', i), i);
  }
  return rows;
}

// Пять заданий одного вводного текста выдаются вместе. Внутренний
// идентификатор группы не попадает в ответ ученику.
export function practicalBlocks(rows: Prisma.BankTaskCreateManyInput[]) {
  const groups = new Map<string, string[]>();
  for (const t of rows) {
    if (t.examCode !== 'OGE_MATH' || t.number > 5) continue;
    const context = t.condition.split('\n')[0];
    if (!groups.has(context)) groups.set(context, []);
    groups.get(context)![t.number - 1] = t.id;
  }
  return [...groups.values()];
}

const catalog = mathBank();
// Методическая разбивка по способу решения внутри каждого номера.
const advanced: Record<string, string[]> = {
  OGE_MATH:
    'route fraction negative radical quadratic tokens parabolas temperature flip sum legs chord rhombus midpoint rectangle'.split(
      ' ',
    ),
  EGE_MATH_BASE:
    'pack units average power test taxi pressure sets cells ladder water circle cone ratio rise log root rootOrder multiple15 salt points'.split(
      ' ',
    ),
  EGE_MATH_PROFILE:
    'incircle norm sphere interval total log trig motion brake travel intersection maximum'.split(
      ' ',
    ),
};
const prototypes = [
  ...new Set(catalog.map((t) => t.prototype).filter((s): s is string => !!s)),
];
export function prototypesForLevel(code: string, level: 'basic' | 'advanced') {
  return prototypes.filter((p) => {
    const [exam, , kind] = p.split(':');
    return (
      code === exam && advanced[code]?.includes(kind) === (level === 'advanced')
    );
  });
}
export const blocks = practicalBlocks(catalog);

@Injectable()
export class MathCatalog implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}
  async onApplicationBootstrap() {
    // ID фиксированы. Не затираем правки администратора, не возвращаем
    // архивированные задания. Два запуска могут безопасно совпасть.
    const count = await this.prisma.bankTask.count({
      where: { id: { in: catalog.map((t) => t.id) } },
    });
    if (count === catalog.length) return;
    await this.prisma.bankTask.createMany({
      data: catalog,
      skipDuplicates: true,
    });
  }
}
