import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  acceptMachineOfferSchema,
  createMachineOfferSchema,
  emailMachineOfferSchema,
  machineOfferContactSchema,
  machineOfferLineSchema,
  machineOfferQuerySchema,
  markMachineOfferSentSchema,
  rejectMachineOfferSchema,
  updateMachineOfferSchema,
  type AcceptMachineOfferInput,
  type CreateMachineOfferInput,
  type EmailMachineOfferInput,
  type MachineOfferContactInput,
  type MachineOfferLineInput,
  type MachineOfferQuery,
  type MarkMachineOfferSentInput,
  type RejectMachineOfferInput,
  type UpdateMachineOfferInput,
} from '@motorops/shared';
import { OffersPolicy } from './offers.policy.js';
import { OffersService } from './offers.service.js';

/** Offers of catalogue machines to customers (ADR 0069). */
@Controller('machine-offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get()
  @Can(OffersPolicy, 'view')
  list(@Query({ schema: machineOfferQuerySchema }) query: MachineOfferQuery) {
    return this.offers.list(query);
  }

  @Get(':id')
  @Can(OffersPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.offers.get(id);
  }

  @Get(':id/pdf')
  @Can(OffersPolicy, 'view')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { bytes, filename } = await this.offers.pdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `inline; filename="${filename}"` });
  }

  @Post()
  @Can(OffersPolicy, 'manage')
  create(@Body({ schema: createMachineOfferSchema }) body: CreateMachineOfferInput) {
    return this.offers.create(body);
  }

  @Patch(':id')
  @Can(OffersPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateMachineOfferSchema }) body: UpdateMachineOfferInput) {
    return this.offers.update(id, body);
  }

  @Delete(':id')
  @Can(OffersPolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.offers.remove(id);
  }

  /** New draft with the same machines: what has been sent is not changed. */
  @Post(':id/duplicate')
  @Can(OffersPolicy, 'manage')
  duplicate(@Param('id', ParseUUIDPipe) id: string) {
    return this.offers.duplicate(id);
  }

  @Post(':id/lines')
  @Can(OffersPolicy, 'manage')
  addLine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: machineOfferLineSchema }) body: MachineOfferLineInput) {
    return this.offers.addLine(id, body);
  }

  @Patch(':id/lines/:lineId')
  @Can(OffersPolicy, 'manage')
  updateLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string, @Body({ schema: machineOfferLineSchema }) body: MachineOfferLineInput) {
    return this.offers.updateLine(id, lineId, body);
  }

  @Delete(':id/lines/:lineId')
  @Can(OffersPolicy, 'manage')
  removeLine(@Param('id', ParseUUIDPipe) id: string, @Param('lineId', ParseUUIDPipe) lineId: string) {
    return this.offers.removeLine(id, lineId);
  }

  @Post(':id/email')
  @Can(OffersPolicy, 'manage')
  email(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: emailMachineOfferSchema }) body: EmailMachineOfferInput) {
    return this.offers.email(id, body);
  }

  @Post(':id/mark-sent')
  @Can(OffersPolicy, 'manage')
  markSent(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: markMachineOfferSentSchema }) body: MarkMachineOfferSentInput) {
    return this.offers.markSent(id, body);
  }

  @Post(':id/contacts')
  @Can(OffersPolicy, 'manage')
  addContact(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: machineOfferContactSchema }) body: MachineOfferContactInput) {
    return this.offers.addContact(id, body);
  }

  @Post(':id/accept')
  @Can(OffersPolicy, 'manage')
  accept(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: acceptMachineOfferSchema }) body: AcceptMachineOfferInput) {
    return this.offers.decide(id, 'ACCEPTED', body.note);
  }

  @Post(':id/reject')
  @Can(OffersPolicy, 'manage')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: rejectMachineOfferSchema }) body: RejectMachineOfferInput) {
    return this.offers.decide(id, 'REJECTED', body.note);
  }
}
