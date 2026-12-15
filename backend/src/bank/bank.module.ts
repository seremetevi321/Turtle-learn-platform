import { MathCatalog } from './math/catalog';
import { Module } from '@nestjs/common';
import { BankController } from './bank.controller';
import { BankService } from './bank.service';
import { BankImportService } from './bank-import.service';
import { TrainingsService } from './trainings.service';
import { MockExamsService } from './mock-exams.service';

@Module({
  providers: [
    MathCatalog,
    BankService,
    BankImportService,
    TrainingsService,
    MockExamsService,
  ],
  controllers: [BankController],
})
export class BankModule {}
