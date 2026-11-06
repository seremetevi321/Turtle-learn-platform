import { Module } from '@nestjs/common';
import { LinksModule } from '../links/links.module';
import { ChatModule } from '../chat/chat.module';
import { AdminController, StudentCheckInsController } from './admin.controller';
import { AdminPeopleService } from './admin-people.service';
import { AdminFinanceService } from './admin-finance.service';
import { AdminMonitorService } from './admin-monitor.service';
import { CheckInsService } from './check-ins.service';

@Module({
  imports: [LinksModule, ChatModule],
  controllers: [AdminController, StudentCheckInsController],
  providers: [
    AdminPeopleService,
    AdminFinanceService,
    AdminMonitorService,
    CheckInsService,
  ],
})
export class AdminModule {}
