import { Module } from '@nestjs/common';
import { SpecialWorkService } from './special-work.service';
import { SpecialWorkController } from './special-work.controller';

@Module({
  providers: [SpecialWorkService],
  controllers: [SpecialWorkController],
})
export class SpecialWorkModule {}
