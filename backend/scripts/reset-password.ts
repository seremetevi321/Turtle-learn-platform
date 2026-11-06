/**
 * Сбросить пароль: `npm run reset-password -- почта@пример.ру`
 *
 * Печатает временный пароль и закрывает все сессии пользователя. Нужен,
 * когда в кабинет руководителя не войти (например, забыт пароль самого
 * руководителя). Остальным пароль сбрасывает руководитель в своём кабинете.
 */
import { PrismaClient } from '@prisma/client';
import { hashPassword, temporaryPassword } from '../src/auth/passwords';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Укажите почту: npm run reset-password -- почта@пример.ру');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (!user) {
      console.error(`Пользователь ${email} не найден`);
      process.exit(1);
    }
    const password = temporaryPassword();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(password) },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    console.log(`Новый пароль для ${email}: ${password}`);
    console.log('Войдите с ним и смените пароль в профиле.');
  } finally {
    await prisma.$disconnect();
  }
}

void main();
