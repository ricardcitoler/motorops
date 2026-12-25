import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { searchQuerySchema, type SearchQuery } from '@motorops/shared';
import { SearchService } from './search.service.js';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Any user of the workshop can search; the service trims the groups by role. */
  @Get()
  @Can.Anyone()
  query(@Query({ schema: searchQuerySchema }) query: SearchQuery) {
    return this.search.search(query);
  }
}
