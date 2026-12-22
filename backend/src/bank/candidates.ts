import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PickTasksDto, BankSelectionDto } from './dto/training.dto';
import { prototypesForLevel } from './math/catalog';

export interface Candidate {
  id: string;
  number: number;
  prototype: string | null;
  last: Date | null;
  mistake: boolean;
  pending: boolean;
  block: string | null;
}

// Выбираем ограниченный набор на каждый номер. История — только этой пары,
// даже если один ученик занимается с несколькими преподавателями.
export async function candidatesFor(
  prisma: PrismaService,
  teacherId: string,
  linkId: string | null,
  dto: PickTasksDto,
  practical: boolean,
) {
  const numbers = dto.plan.map((p) => p.number);
  const filters = sourceFilters(teacherId, dto);
  filters.push(Prisma.sql`b.number IN (${Prisma.join(numbers)})`);
  if (dto.exclude?.length)
    filters.push(Prisma.sql`b.id NOT IN (${Prisma.join(dto.exclude)})`);
  const block = practical
    ? Prisma.sql`CASE WHEN b.number<=5 THEN CASE
 WHEN b.id LIKE 'tlmath27-%' THEN 'builtin:' || split_part(b.condition,chr(10),1)
 WHEN b."blockKey" IS NOT NULL THEN b."collectionId" || ':' || b."blockKey" END END`
    : Prisma.sql`NULL::text`;
  // Ранжируем блоки целиком, иначе ограничение выдачи могло бы разорвать №1–5.
  const groups = practical
    ? Prisma.sql`, complete AS (
 SELECT block FROM pool WHERE block IS NOT NULL GROUP BY block
 HAVING count(*)=5 AND count(DISTINCT number)=5
 ORDER BY bool_or(pending),bool_or(mistake) DESC,max(last) NULLS FIRST,random() LIMIT 1
 )`
    : Prisma.empty;
  const extra = practical
    ? Prisma.sql` OR block IN (SELECT block FROM complete)`
    : Prisma.empty;
  return prisma.$queryRaw<Candidate[]>`
 WITH history AS (
 ${history(teacherId, linkId, dto, numbers)}
 ), pool AS (
 SELECT b.id,b.number,b.prototype,h.last,coalesce(h.pending,false) AS pending,
 (${!!linkId && dto.repeatMistakes !== false}::boolean AND coalesce(h.wrong,false) AND NOT h.pending) AS mistake,
 ${block} AS block
 FROM "BankTask" b LEFT JOIN history h ON h."taskId"=b.id WHERE ${Prisma.join(filters, ' AND ')}
 ) ${groups}, ranked AS (
 SELECT *,row_number() OVER(PARTITION BY number ORDER BY pending,mistake DESC,last NULLS FIRST,random()) AS pos FROM pool
 )
 SELECT id,number,prototype,last,mistake,pending,block FROM ranked WHERE pos<=80 ${extra}`;
}

function sourceFilters(teacherId: string, dto: BankSelectionDto) {
  const filters = [
    Prisma.sql`b."archivedAt" IS NULL`,
    Prisma.sql`b."examCode"=${dto.examCode}`,

    dto.scope === 'own'
      ? Prisma.sql`b."ownerTeacherId"=${teacherId}`
      : dto.scope === 'builtin'
        ? Prisma.sql`b."ownerTeacherId" IS NULL AND b.id LIKE 'tlmath27-%'`
        : dto.scope === 'base'
          ? Prisma.sql`b."ownerTeacherId" IS NULL`
          : Prisma.sql`(b."ownerTeacherId" IS NULL OR b."ownerTeacherId"=${teacherId})`,
  ];
  if (dto.collectionId)
    filters.push(Prisma.sql`b."collectionId"=${dto.collectionId}`);
  if (dto.level)
    filters.push(
      Prisma.sql`b.prototype IN (${Prisma.join(prototypesForLevel(dto.examCode, dto.level))})`,
    );

  return filters;
}
function history(
  teacherId: string,
  linkId: string | null,
  dto: BankSelectionDto,
  numbers?: number[],
) {
  return Prisma.sql` SELECT DISTINCT ON (i."taskId") i."taskId",coalesce(t."submittedAt",t."createdAt") AS last,
 i."isCorrect" IS FALSE AND t.status='SUBMITTED' AS wrong,
 bool_or(t.status='ASSIGNED') OVER(PARTITION BY i."taskId") AS pending
 FROM "TrainingItem" i JOIN "Training" t ON t.id=i."trainingId"
 WHERE t."linkId"=${linkId} AND t."teacherId"=${teacherId} AND t."examCode"=${dto.examCode}
 ${numbers ? Prisma.sql`AND i.number IN (${Prisma.join(numbers)})` : Prisma.empty}
 ORDER BY i."taskId", t."submittedAt" DESC NULLS LAST,t."createdAt" DESC,t.id DESC
`;
}

export function outstanding(
  prisma: PrismaService,
  teacherId: string,
  linkId: string,
  dto: BankSelectionDto,
) {
  const filters = sourceFilters(teacherId, dto);
  return prisma.$queryRaw<{ number: number; count: number }[]>`
 WITH history AS (${history(teacherId, linkId, dto)})
 SELECT b.number,LEAST(count(*),2)::int AS count
 FROM history h JOIN "BankTask" b ON b.id=h."taskId"
 WHERE h.wrong AND NOT h.pending AND ${Prisma.join(filters, ' AND ')}
 GROUP BY b.number ORDER BY min(h.last),b.number LIMIT 3`;
}
