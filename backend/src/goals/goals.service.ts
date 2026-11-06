import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileResolverService } from '../common/profile-resolver.service';
import { CreateGoalDto } from './dto/create-goal.dto';

@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileResolverService,
  ) {}

  async create(studentUserId: string, dto: CreateGoalDto) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);

    return this.prisma.goal.create({
      data: {
        studentId,
        title: dto.title,
        subject: dto.subject,
        targetDate: dto.targetDate ? new Date(dto.targetDate) : undefined,
        targetScore: dto.targetScore,
        steps: {
          create: dto.steps.map((title, index) => ({ title, order: index })),
        },
      },
      include: { steps: { orderBy: { order: 'asc' } } },
    });
  }

  async listForStudent(studentUserId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    return this.prisma.goal.findMany({
      where: { studentId },
      include: { steps: { orderBy: { order: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async toggleStep(studentUserId: string, stepId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const step = await this.prisma.goalStep.findUnique({
      where: { id: stepId },
      include: { goal: true },
    });
    if (!step) throw new NotFoundException('Шаг не найден');
    if (step.goal.studentId !== studentId) {
      throw new ForbiddenException('Эта цель принадлежит другому ученику');
    }

    return this.prisma.goalStep.update({
      where: { id: stepId },
      data: { completed: !step.completed },
    });
  }

  async remove(studentUserId: string, goalId: string) {
    const studentId = await this.profiles.getStudentProfileId(studentUserId);
    const goal = await this.prisma.goal.findUnique({ where: { id: goalId } });
    if (!goal) throw new NotFoundException('Цель не найдена');
    if (goal.studentId !== studentId) {
      throw new ForbiddenException('Эта цель принадлежит другому ученику');
    }
    await this.prisma.goal.delete({ where: { id: goalId } });
    return { deleted: true };
  }
}
