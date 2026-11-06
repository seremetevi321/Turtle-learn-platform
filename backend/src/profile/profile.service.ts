import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { UpdateTeacherProfileDto } from './dto/update-teacher-profile.dto';
import { UpdateStudentProfileDto } from './dto/update-student-profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  getTeacherProfile(userId: string) {
    return this.prisma.teacherProfile.findUniqueOrThrow({ where: { userId } });
  }

  async updateTeacherProfile(userId: string, dto: UpdateTeacherProfileDto) {
    await this.assertAvatar(userId, dto.avatarUrl);
    return this.prisma.teacherProfile.update({
      where: { userId },
      data: dto,
    });
  }

  getStudentProfile(userId: string) {
    return this.prisma.studentProfile.findUniqueOrThrow({ where: { userId } });
  }

  async updateStudentProfile(userId: string, dto: UpdateStudentProfileDto) {
    await this.assertAvatar(userId, dto.avatarUrl);
    return this.prisma.studentProfile.update({
      where: { userId },
      data: dto,
    });
  }

  /** Публичная страница учителя — то, что увидит потенциальный ученик до регистрации */
  getPublicTeacherProfile(teacherId: string) {
    // Уволенного и ещё не подтверждённого преподавателя на публичной
    // странице нет
    return this.prisma.teacherProfile.findUniqueOrThrow({
      where: { id: teacherId, status: 'APPROVED' },
      select: {
        id: true,
        fullName: true,
        bio: true,
        subjects: true,
        avatarUrl: true,
      },
    });
  }

  /** Фото профиля — только свой загруженный файл */
  private async assertAvatar(userId: string, avatarUrl?: string | null) {
    if (avatarUrl) await this.uploads.assertOwned(userId, [avatarUrl]);
  }
}
