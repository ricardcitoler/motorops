import { Module } from '@nestjs/common';
import { AdvisorExportService } from './advisor-export.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsPolicy } from './reports.policy.js';
import { ReportsService } from './reports.service.js';
import { TodayService } from './today.service.js';

@Module({ controllers: [ReportsController], providers: [ReportsService, TodayService, AdvisorExportService, ReportsPolicy] })
export class ReportsModule {}
