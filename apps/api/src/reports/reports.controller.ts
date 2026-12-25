import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { pageQuerySchema, reportQuerySchema, type PageQuery, type ReportQuery } from '@motorops/shared';
import { ReportsPolicy } from './reports.policy.js';
import { AdvisorExportService } from './advisor-export.service.js';
import { ReportsService } from './reports.service.js';
import { TodayService } from './today.service.js';

@Controller()
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly todayService: TodayService,
    private readonly advisor: AdvisorExportService,
  ) {}

  @Get('reports/overview')
  @Can(ReportsPolicy, 'overview')
  overview(@Query({ schema: reportQuerySchema }) query: ReportQuery) {
    return this.reports.overview(query);
  }

  @Get('reports/today')
  @Can(ReportsPolicy, 'overview')
  today() {
    return this.todayService.today();
  }

  @Get('reports/worker-utilization')
  @Can(ReportsPolicy, 'utilization')
  utilization(@Query({ schema: reportQuerySchema }) query: ReportQuery) {
    return this.reports.utilization(query);
  }

  @Get('reports/advisor-export')
  @Can(ReportsPolicy, 'advisorExport')
  advisorExport(@Query({ schema: reportQuerySchema }) query: ReportQuery) {
    return this.advisor.export(query);
  }

  @Get('audit-events')
  @Can(ReportsPolicy, 'audit')
  audit(@Query({ schema: pageQuerySchema }) query: PageQuery) {
    return this.reports.auditEvents(query);
  }
}
