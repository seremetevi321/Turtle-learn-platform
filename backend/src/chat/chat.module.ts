import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ConversationsService } from './conversations.service';
import { ChatRealtimeService } from './chat-realtime.service';
import { ChatBackfillService } from './chat-backfill.service';

@Module({
  imports: [JwtModule.register({})],
  providers: [
    ConversationsService,
    ChatRealtimeService,
    ChatGateway,
    ChatBackfillService,
  ],
  controllers: [ChatController],
  // Связям нужен личный чат при создании и уборка участников при архивации
  exports: [ConversationsService, ChatRealtimeService],
})
export class ChatModule {}
