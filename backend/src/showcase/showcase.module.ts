import { Module } from '@nestjs/common';
import { ShowcaseService } from './showcase.service';
import {
  AdminShowcaseController,
  PublicShowcaseController,
} from './showcase.controller';

@Module({
  controllers: [PublicShowcaseController, AdminShowcaseController],
  providers: [ShowcaseService],
})
export class ShowcaseModule {}
