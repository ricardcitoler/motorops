import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can, Policy } from '@nestjs/authorization';
import {
  applyJobTemplateSchema,
  can,
  createJobTemplateSchema,
  jobTemplatePartSchema,
  jobTemplateTaskSchema,
  listQuerySchema,
  updateJobTemplateSchema,
  type ApplyJobTemplateInput,
  type CreateJobTemplateInput,
  type JobTemplatePartInput,
  type JobTemplateTaskInput,
  type ListQuery,
  type UpdateJobTemplateInput,
} from '@motorops/shared';
import type { AuthUser } from '../auth/auth-user.js';
import { BillingModule } from '../billing/billing.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { JobTemplatesService } from './job-templates.service.js';

/** Used by whoever prepares quotes; written by whoever also decides a work order's tasks. */
@Policy()
export class JobTemplatePolicy {
  use(user: AuthUser | null) {
    return can(user, 'quotes.manage');
  }

  manage(user: AuthUser | null) {
    return can(user, 'quotes.manage') && can(user, 'workOrders.manage');
  }
}

@Controller('job-templates')
export class JobTemplatesController {
  constructor(private readonly templates: JobTemplatesService) {}

  @Get()
  @Can(JobTemplatePolicy, 'use')
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return this.templates.list(query);
  }

  @Get(':id')
  @Can(JobTemplatePolicy, 'use')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(id);
  }

  @Post()
  @Can(JobTemplatePolicy, 'manage')
  create(@Body({ schema: createJobTemplateSchema }) body: CreateJobTemplateInput) {
    return this.templates.create(body);
  }

  @Post('base')
  @Can(JobTemplatePolicy, 'manage')
  loadBase() {
    return this.templates.loadBase();
  }

  @Patch(':id')
  @Can(JobTemplatePolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateJobTemplateSchema }) body: UpdateJobTemplateInput) {
    return this.templates.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(JobTemplatePolicy, 'manage')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.templates.remove(id);
  }

  @Post(':id/tasks')
  @Can(JobTemplatePolicy, 'manage')
  addTask(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: jobTemplateTaskSchema }) body: JobTemplateTaskInput) {
    return this.templates.addTask(id, body);
  }

  @Patch(':id/tasks/:taskId')
  @Can(JobTemplatePolicy, 'manage')
  updateTask(@Param('id', ParseUUIDPipe) id: string, @Param('taskId', ParseUUIDPipe) taskId: string, @Body({ schema: jobTemplateTaskSchema }) body: JobTemplateTaskInput) {
    return this.templates.updateTask(id, taskId, body);
  }

  @Delete(':id/tasks/:taskId')
  @HttpCode(204)
  @Can(JobTemplatePolicy, 'manage')
  async removeTask(@Param('id', ParseUUIDPipe) id: string, @Param('taskId', ParseUUIDPipe) taskId: string) {
    await this.templates.removeTask(id, taskId);
  }

  @Post(':id/parts')
  @Can(JobTemplatePolicy, 'manage')
  addPart(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: jobTemplatePartSchema }) body: JobTemplatePartInput) {
    return this.templates.addPart(id, body);
  }

  @Patch(':id/parts/:partId')
  @Can(JobTemplatePolicy, 'manage')
  updatePart(@Param('id', ParseUUIDPipe) id: string, @Param('partId', ParseUUIDPipe) partId: string, @Body({ schema: jobTemplatePartSchema }) body: JobTemplatePartInput) {
    return this.templates.updatePart(id, partId, body);
  }

  @Delete(':id/parts/:partId')
  @HttpCode(204)
  @Can(JobTemplatePolicy, 'manage')
  async removePart(@Param('id', ParseUUIDPipe) id: string, @Param('partId', ParseUUIDPipe) partId: string) {
    await this.templates.removePart(id, partId);
  }
}

@Controller('work-orders/:id/job-templates')
export class WorkOrderJobTemplatesController {
  constructor(private readonly templates: JobTemplatesService) {}

  @Post()
  @Can(JobTemplatePolicy, 'use')
  apply(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: applyJobTemplateSchema }) { jobTemplateId }: ApplyJobTemplateInput) {
    return this.templates.apply(id, jobTemplateId);
  }
}

@Module({
  imports: [BillingModule, InventoryModule],
  controllers: [JobTemplatesController, WorkOrderJobTemplatesController],
  providers: [JobTemplatesService, JobTemplatePolicy],
})
export class JobTemplatesModule {}
