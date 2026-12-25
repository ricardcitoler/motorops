import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsPolicy } from './analytics.policy.js';
import { AnalyticsService } from './analytics.service.js';
import { DashboardsController } from './dashboards.controller.js';
import { DashboardsService } from './dashboards.service.js';
import { MetricsService } from './metrics.service.js';

@Module({
  controllers: [AnalyticsController, DashboardsController],
  providers: [AnalyticsService, MetricsService, DashboardsService, AnalyticsPolicy],
  exports: [MetricsService, DashboardsService],
})
export class AnalyticsModule {}
