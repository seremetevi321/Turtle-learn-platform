/**
 * Назначить руководителя: `npm run make-admin -- почта@пример.ру`
 * Снять: `npm run make-admin -- почта@пример.ру --remove`
 *
 * Запускается на сервере, где лежит база. Доступ к кабинету руководителя
 * выдаётся только так — через сайт его получить нельзя.
 */
import { PrismaClient, TeacherStatus } from '@prisma/client';

async function main() {
  const [rawEmail, flag] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  if (!email) {
    console.error('Укажите почту: npm run make-admin -- почта@пример.ру');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { teacherProfile: true },
    });
    if (!user) {
      console.error(
        `Пользователь ${email} не найден — сначала зарегистрируйтесь на сайте`,
      );
      process.exit(1);
    }
    const remove = flag === '--remove';
    await prisma.user.update({
      where: { id: user.id },
      data: { isAdmin: !remove },
    });
    // Руководитель-преподаватель не должен ждать подтверждения сам у себя
    if (!remove && user.teacherProfile?.status === TeacherStatus.PENDING) {
      await prisma.teacherProfile.update({
        where: { id: user.teacherProfile.id },
        data: { status: TeacherStatus.APPROVED, approvedAt: new Date() },
      });
    }
    console.log(
      remove
        ? `${email} больше не руководитель`
        : `${email} теперь руководитель. Перезайдите на сайт — появится «Кабинет руководителя».`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
