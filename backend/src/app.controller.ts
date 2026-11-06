import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from './prisma/prisma.service';

/**
 * Проверка живости для docker/оркестратора и для себя: «сервер отвечает»
 * и «сервер видит базу» — разные вещи, поэтому база проверяется запросом.
 */
@SkipThrottle()
@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'unavailable',
      });
    }
    return {
      status: 'ok',
      database: 'ok',
      uptime: Math.round(process.uptime()),
    };
  }
}
