import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  completeInterventionSchema,
  createInterventionSchema,
  interventionPartSchema,
  interventionQuerySchema,
  signInterventionSchema,
  updateInterventionSchema,
  type CompleteInterventionInput,
  type CreateInterventionInput,
  type InterventionPartInput,
  type InterventionQuery,
  type SignInterventionInput,
  type UpdateInterventionInput,
} from '@motorops/shared';
import { FleetPolicy } from './fleet.policy.js';
import { InterventionsService } from './interventions.service.js';

/** Repairs and maintenance of the fleet's machines. */
@Controller('fleet/interventions')
export class InterventionsController {
  constructor(private readonly interventions: InterventionsService) {}

  @Get()
  @Can(FleetPolicy, 'view')
  list(@Query({ schema: interventionQuerySchema }) query: InterventionQuery) {
    return this.interventions.list(query);
  }

  @Get(':id')
  @Can(FleetPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.interventions.get(id);
  }

  @Post()
  @Can(FleetPolicy, 'service')
  create(@Body({ schema: createInterventionSchema }) input: CreateInterventionInput) {
    return this.interventions.create(input);
  }

  @Patch(':id')
  @Can(FleetPolicy, 'service')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateInterventionSchema }) input: UpdateInterventionInput) {
    return this.interventions.update(id, input);
  }

  @Post(':id/start')
  @Can(FleetPolicy, 'service')
  start(@Param('id', ParseUUIDPipe) id: string) {
    return this.interventions.start(id);
  }

  @Post(':id/complete')
  @Can(FleetPolicy, 'service')
  complete(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: completeInterventionSchema }) input: CompleteInterventionInput) {
    return this.interventions.complete(id, input);
  }

  @Post(':id/cancel')
  @Can(FleetPolicy, 'service')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.interventions.cancel(id);
  }

  /** Customer signature on the job sheet. */
  @Post(':id/signature')
  @Can(FleetPolicy, 'service')
  sign(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: signInterventionSchema }) input: SignInterventionInput) {
    return this.interventions.sign(id, input);
  }

  @Get(':id/report.pdf')
  @Can(FleetPolicy, 'view')
  async report(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.interventions.reportPdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }

  @Post(':id/parts')
  @Can(FleetPolicy, 'service')
  addPart(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: interventionPartSchema }) input: InterventionPartInput) {
    return this.interventions.addPart(id, input);
  }

  @Delete(':id/parts/:partId')
  @Can(FleetPolicy, 'service')
  removePart(@Param('id', ParseUUIDPipe) id: string, @Param('partId', ParseUUIDPipe) partId: string) {
    return this.interventions.removePart(id, partId);
  }
}
