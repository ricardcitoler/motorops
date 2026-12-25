import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogService } from './catalog.service.js';
import { OffersController } from './offers.controller.js';
import { OffersPolicy } from './offers.policy.js';
import { OffersService } from './offers.service.js';

@Module({
  controllers: [CatalogController, OffersController],
  providers: [CatalogService, CatalogPolicy, OffersService, OffersPolicy],
  exports: [CatalogService],
})
export class CatalogModule {}
