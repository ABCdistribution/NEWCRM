import { Module } from '@nestjs/common';
import { MobileController } from './mobile.controller';
import { JournalMobileService } from './journal.service';
import { MobileService } from './mobile.service';

@Module({
  controllers: [MobileController],
  providers: [MobileService, JournalMobileService],
})
export class MobileModule {}
