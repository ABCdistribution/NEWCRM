import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ApkService } from './apk.service';
import { AppareilsService } from './appareils.service';

@Module({
  controllers: [AdminController],
  providers: [AdminService, ApkService, AppareilsService],
})
export class AdminModule {}
