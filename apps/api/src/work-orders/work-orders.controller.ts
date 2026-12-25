import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  createAssignmentSchema,
  createTaskSchema,
  createWorkOrderSchema,
  receptionSchema,
  transitionSchema,
  updateTaskSchema,
  updateWorkOrderSchema,
  workOrderQuerySchema,
  type CreateAssignmentInput,
  type CreateTaskInput,
  type CreateWorkOrderInput,
  type ReceptionInput,
  type TransitionInput,
  type UpdateTaskInput,
  type UpdateWorkOrderInput,
  type WorkOrderQuery,
} from '@motorops/shared';
import { WorkOrderPolicy } from './work-order.policy.js';
import { ReceptionService } from './reception.service.js';
import { WorkOrdersService } from './work-orders.service.js';

@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly reception: ReceptionService,
  ) {}

  @Get()
  @Can(WorkOrderPolicy, 'view')
  list(@Query({ schema: workOrderQuerySchema }) query: WorkOrderQuery) {
    return this.workOrders.list(query);
  }

  @Get(':id')
  @Can(WorkOrderPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.get(id);
  }

  @Post()
  @Can(WorkOrderPolicy, 'create')
  create(@Body({ schema: createWorkOrderSchema }) body: CreateWorkOrderInput) {
    return this.workOrders.create(body);
  }

  /** Front desk: customer, vehicle and order in one go. */
  @Post('reception')
  @Can(WorkOrderPolicy, 'create')
  receive(@Body({ schema: receptionSchema }) body: ReceptionInput) {
    return this.reception.receive(body);
  }

  @Patch(':id')
  @Can(WorkOrderPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateWorkOrderSchema }) body: UpdateWorkOrderInput) {
    return this.workOrders.update(id, body);
  }

  /** Which role can make each transition is decided by WORK_ORDER_TRANSITIONS in the service. */
  @Post(':id/transitions')
  @Can(WorkOrderPolicy, 'view')
  transition(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: transitionSchema }) body: TransitionInput) {
    return this.workOrders.transition(id, body);
  }

  @Post(':id/tasks')
  @Can(WorkOrderPolicy, 'manage')
  addTask(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createTaskSchema }) body: CreateTaskInput) {
    return this.workOrders.addTask(id, body);
  }

  @Patch(':id/tasks/:taskId')
  @Can(WorkOrderPolicy, 'work')
  updateTask(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body({ schema: updateTaskSchema }) body: UpdateTaskInput,
  ) {
    return this.workOrders.updateTask(id, taskId, body);
  }

  @Delete(':id/tasks/:taskId')
  @HttpCode(204)
  @Can(WorkOrderPolicy, 'manage')
  async removeTask(@Param('id', ParseUUIDPipe) id: string, @Param('taskId', ParseUUIDPipe) taskId: string) {
    await this.workOrders.removeTask(id, taskId);
  }

  @Post(':id/assignments')
  @Can(WorkOrderPolicy, 'manage')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createAssignmentSchema }) body: CreateAssignmentInput) {
    return this.workOrders.assign(id, body);
  }

  @Delete(':id/assignments/:assignmentId')
  @HttpCode(204)
  @Can(WorkOrderPolicy, 'manage')
  async unassign(@Param('id', ParseUUIDPipe) id: string, @Param('assignmentId', ParseUUIDPipe) assignmentId: string) {
    await this.workOrders.unassign(id, assignmentId);
  }
}
