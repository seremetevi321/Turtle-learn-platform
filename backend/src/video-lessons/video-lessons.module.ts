import { Module } from '@nestjs/common';
import { VideoLessonsService } from './video-lessons.service';
import { VideoLessonsController } from './video-lessons.controller';

@Module({
  providers: [VideoLessonsService],
  controllers: [VideoLessonsController],
})
export class VideoLessonsModule {}
