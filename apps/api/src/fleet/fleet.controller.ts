import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  availabilityQuerySchema,
  cancelContractSchema,
  closeContractSchema,
  contractQuerySchema,
  createContractSchema,
  createMachineSchema,
  machineQuerySchema,
  updateContractSchema,
  updateMachineSchema,
  type AvailabilityQuery,
  type CancelContractInput,
  type CloseContractInput,
  type ContractQuery,
  type CreateContractInput,
  type CreateMachineInput,
  type MachineQuery,
  type UpdateContractInput,
  type UpdateMachineInput,
  hourReadingSchema,
  type HourReadingInput,
} from '@motorops/shared';
import { FleetPolicy } from './fleet.policy.js';
import { FleetService } from './fleet.service.js';

/** Machinery fleet: machines (`/fleet/machines`) and contracts with customers (`/fleet/contracts`). */
@Controller('fleet')
export class FleetController {
  constructor(private readonly fleet: FleetService) {}

  @Get('machines')
  @Can(FleetPolicy, 'view')
  listMachines(@Query({ schema: machineQuerySchema }) query: MachineQuery) {
    return this.fleet.listMachines(query);
  }

  @Get('machines/:id')
  @Can(FleetPolicy, 'view')
  getMachine(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleet.getMachine(id);
  }

  @Post('machines')
  @Can(FleetPolicy, 'manage')
  createMachine(@Body({ schema: createMachineSchema }) body: CreateMachineInput) {
    return this.fleet.createMachine(body);
  }

  @Patch('machines/:id')
  @Can(FleetPolicy, 'manage')
  updateMachine(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateMachineSchema }) body: UpdateMachineInput) {
    return this.fleet.updateMachine(id, body);
  }

  @Delete('machines/:id')
  @Can(FleetPolicy, 'manage')
  @HttpCode(204)
  removeMachine(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleet.removeMachine(id);
  }

  @Post('machines/:id/hours')
  @Can(FleetPolicy, 'service')
  @HttpCode(200)
  readHours(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: hourReadingSchema }) body: HourReadingInput) {
    return this.fleet.readHours(id, body);
  }

  @Get('availability')
  @Can(FleetPolicy, 'view')
  availability(@Query({ schema: availabilityQuerySchema }) query: AvailabilityQuery) {
    return this.fleet.availability(query);
  }

  @Get('contracts')
  @Can(FleetPolicy, 'viewContracts')
  listContracts(@Query({ schema: contractQuerySchema }) query: ContractQuery) {
    return this.fleet.listContracts(query);
  }

  @Get('contracts/:id')
  @Can(FleetPolicy, 'viewContracts')
  getContract(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleet.getContract(id);
  }

  /** `?download=1` downloads it; without it, it opens in the browser's viewer (the web app embeds it). */
  @Get('contracts/:id/pdf')
  @Can(FleetPolicy, 'viewContracts')
  async contractPdf(@Param('id', ParseUUIDPipe) id: string, @Query('download') download?: string) {
    const { bytes, filename } = await this.fleet.contractPdf(id);
    return new StreamableFile(bytes, { type: 'application/pdf', disposition: `${download ? 'attachment' : 'inline'}; filename="${filename}"` });
  }

  @Post('contracts')
  @Can(FleetPolicy, 'contracts')
  createContract(@Body({ schema: createContractSchema }) body: CreateContractInput) {
    return this.fleet.createContract(body);
  }

  @Patch('contracts/:id')
  @Can(FleetPolicy, 'contracts')
  updateContract(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateContractSchema }) body: UpdateContractInput) {
    return this.fleet.updateContract(id, body);
  }

  @Post('contracts/:id/activate')
  @Can(FleetPolicy, 'contracts')
  @HttpCode(200)
  activate(@Param('id', ParseUUIDPipe) id: string) {
    return this.fleet.activate(id);
  }

  @Post('contracts/:id/close')
  @Can(FleetPolicy, 'contracts')
  @HttpCode(200)
  close(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: closeContractSchema }) body: CloseContractInput) {
    return this.fleet.close(id, body);
  }

  @Post('contracts/:id/cancel')
  @Can(FleetPolicy, 'contracts')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: cancelContractSchema }) body: CancelContractInput) {
    return this.fleet.cancel(id, body);
  }
}
