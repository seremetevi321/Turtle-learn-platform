import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { UploadOwnershipService } from '../common/upload-ownership.service';
import { CreateFileItemDto } from './dto/create-file-item.dto';
import { Role } from '@prisma/client';

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
    private readonly uploads: UploadOwnershipService,
  ) {}

  async addFile(userId: string, role: Role, dto: CreateFileItemDto) {
    const participantId = await this.profiles.getParticipantProfileId({
      sub: userId,
      role,
    });
    await this.profiles.assertLinkParticipant(dto.linkId, participantId);
    await this.uploads.assertOwned(userId, [dto.fileUrl]);

    return this.prisma.fileLibraryItem.create({
      data: {
        linkId: dto.linkId,
        title: dto.title,
        fileUrl: dto.fileUrl,
        // Пустую строку из формы считаем «без папки», иначе в списке
        // появится папка с пустым именем
        folder: dto.folder?.trim() || null,
        uploadedBy: role,
      },
    });
  }

  async search(userId: string, role: Role, q: string) {
    if (typeof q !== 'string' || q.trim().length < 2 || q.length > 100)
      return [];
    const id = await this.profiles.getParticipantProfileId({
      sub: userId,
      role,
    });
    const owner = role === Role.TEACHER ? { teacherId: id } : { studentId: id };
    const term = {
      contains: q.trim().replace(/[\\_%]/g, '\\$&'),
      mode: 'insensitive' as const,
    };
    return this.prisma.fileLibraryItem.findMany({
      where: {
        link: { ...owner, status: 'ACTIVE' },
        OR: [{ title: term }, { folder: term }],
      },
      select: { id: true, title: true, linkId: true, folder: true },
      take: 10,
      orderBy: { createdAt: 'desc' },
    });
  }
  async listForLink(userId: string, role: Role, linkId: string) {
    const participantId = await this.profiles.getParticipantProfileId({
      sub: userId,
      role,
    });
    // Материалы архивной пары остаются доступны для чтения обеим сторонам
    await this.profiles.assertLinkParticipant(linkId, participantId, {
      allowArchived: true,
    });

    return this.prisma.fileLibraryItem.findMany({
      where: { linkId },
      // Сначала по папке, внутри папки — свежие сверху
      orderBy: [{ folder: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }
}
