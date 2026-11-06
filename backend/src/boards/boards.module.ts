import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { BoardsController } from './boards.controller';
import { BoardsService } from './boards.service';
import { BoardSyncService } from './board-sync.service';
import { BoardsGateway } from './boards.gateway';

@Module({
  imports: [JwtModule.register({})],
  controllers: [BoardsController],
  providers: [BoardsService, BoardSyncService, BoardsGateway],
})
export class BoardsModule {}
