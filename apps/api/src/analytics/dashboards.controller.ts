import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createDashboardSchema,
  metricPeriodSchema,
  moveWidgetSchema,
  updateDashboardSchema,
  widgetSchema,
  type CreateDashboardInput,
  type MetricPeriod,
  type MoveWidgetInput,
  type UpdateDashboardInput,
  type Widget,
} from '@motorops/shared';
import { AnalyticsPolicy } from './analytics.policy.js';
import { DashboardsService } from './dashboards.service.js';

@Controller('dashboards')
@Can(AnalyticsPolicy, 'view')
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get()
  list() {
    return this.dashboards.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.dashboards.get(id);
  }

  @Get(':id/data')
  data(@Param('id', ParseUUIDPipe) id: string, @Query({ schema: metricPeriodSchema }) period: MetricPeriod) {
    return this.dashboards.data(id, period);
  }

  @Post()
  create(@Body({ schema: createDashboardSchema }) body: CreateDashboardInput) {
    return this.dashboards.create(body);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateDashboardSchema }) body: UpdateDashboardInput) {
    return this.dashboards.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.dashboards.remove(id);
  }

  @Post(':id/widgets')
  addWidget(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: widgetSchema }) body: Widget) {
    return this.dashboards.addWidget(id, body);
  }

  @Put(':id/widgets/:widgetId')
  updateWidget(@Param('id', ParseUUIDPipe) id: string, @Param('widgetId', ParseUUIDPipe) widgetId: string, @Body({ schema: widgetSchema }) body: Widget) {
    return this.dashboards.updateWidget(id, widgetId, body);
  }

  @Post(':id/widgets/:widgetId/move')
  @HttpCode(200)
  moveWidget(@Param('id', ParseUUIDPipe) id: string, @Param('widgetId', ParseUUIDPipe) widgetId: string, @Body({ schema: moveWidgetSchema }) body: MoveWidgetInput) {
    return this.dashboards.moveWidget(id, widgetId, body.position);
  }

  @Delete(':id/widgets/:widgetId')
  @HttpCode(204)
  removeWidget(@Param('id', ParseUUIDPipe) id: string, @Param('widgetId', ParseUUIDPipe) widgetId: string) {
    return this.dashboards.removeWidget(id, widgetId);
  }
}
