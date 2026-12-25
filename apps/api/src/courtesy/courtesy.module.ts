import { Module } from '@nestjs/common';
import { CourtesyController } from './courtesy.controller.js';
import { CourtesyPolicy } from './courtesy.policy.js';
import { CourtesyService } from './courtesy.service.js';

@Module({
  controllers: [CourtesyController],
  providers: [CourtesyService, CourtesyPolicy],
})
export class CourtesyModule {}
