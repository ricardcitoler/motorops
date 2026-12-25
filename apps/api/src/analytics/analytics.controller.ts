import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { analyticsQuerySchema, metricRequestSchema, type AnalyticsQuery, type MetricRequest } from '@motorops/shared';
import { AnalyticsPolicy } from './analytics.policy.js';
import { AnalyticsService } from './analytics.service.js';
import { MetricsService } from './metrics.service.js';

@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly metrics: MetricsService,
  ) {}

  @Get()
  @Can(AnalyticsPolicy, 'view')
  get(@Query({ schema: analyticsQuerySchema }) query: AnalyticsQuery) {
    return this.analytics.get(query);
  }

  /** A query against the data catalogue (preview in the builder). It is a read: it uses POST because of the body size. */
  @Post('query')
  @HttpCode(200)
  @Can(AnalyticsPolicy, 'view')
  query(@Body({ schema: metricRequestSchema }) body: MetricRequest) {
    return this.metrics.query(body.query, body.period);
  }
}
