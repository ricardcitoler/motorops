import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import {
  catalogQuerySchema,
  createCatalogModelSchema,
  createCatalogNoteSchema,
  updateCatalogModelSchema,
  type CatalogQuery,
  type CreateCatalogModelInput,
  type CreateCatalogNoteInput,
  type UpdateCatalogModelInput,
} from '@motorops/shared';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogService } from './catalog.service.js';

/** Catalogue of machines that can be offered and notes on when to recommend them (ADR 0020). */
@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('models')
  @Can(CatalogPolicy, 'view')
  list(@Query({ schema: catalogQuerySchema }) query: CatalogQuery) {
    return this.catalog.list(query);
  }

  /** The existing makes, for the filter. */
  @Get('brands')
  @Can(CatalogPolicy, 'view')
  brands() {
    return this.catalog.brands();
  }

  @Get('models/:id')
  @Can(CatalogPolicy, 'view')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.get(id);
  }

  @Post('models')
  @Can(CatalogPolicy, 'manage')
  create(@Body({ schema: createCatalogModelSchema }) body: CreateCatalogModelInput) {
    return this.catalog.create(body);
  }

  @Patch('models/:id')
  @Can(CatalogPolicy, 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateCatalogModelSchema }) body: UpdateCatalogModelInput) {
    return this.catalog.update(id, body);
  }

  @Delete('models/:id')
  @Can(CatalogPolicy, 'manage')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.remove(id);
  }

  /** Loads the missing starter sheets; those already there are left alone. */
  @Post('base')
  @Can(CatalogPolicy, 'manage')
  loadBase() {
    return this.catalog.loadBase();
  }

  @Post('models/:id/notes')
  @Can(CatalogPolicy, 'manage')
  addNote(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createCatalogNoteSchema }) body: CreateCatalogNoteInput) {
    return this.catalog.addNote(id, body);
  }

  @Patch('notes/:id')
  @Can(CatalogPolicy, 'manage')
  updateNote(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: createCatalogNoteSchema }) body: CreateCatalogNoteInput) {
    return this.catalog.updateNote(id, body);
  }

  @Delete('notes/:id')
  @Can(CatalogPolicy, 'manage')
  @HttpCode(204)
  removeNote(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.removeNote(id);
  }
}
