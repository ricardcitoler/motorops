import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BillingPolicy } from './billing.policy.js';
import { CustomerAccountController, InstallmentsController, InterventionBillingController, InvoicesController, QuotesController, VerifactuController, WorkOrderBillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { DocumentLinesService } from './document-lines.service.js';
import { InstallmentsService } from './installments.service.js';
import { PublicQuotesController } from './public-quotes.controller.js';
import { QuotesService } from './quotes.service.js';

@Module({
  imports: [NotificationsModule, InventoryModule],
  controllers: [CustomerAccountController, WorkOrderBillingController, InterventionBillingController, QuotesController, PublicQuotesController, InvoicesController, InstallmentsController, VerifactuController],
  providers: [BillingService, QuotesService, InstallmentsService, DocumentLinesService, BillingPolicy],
  exports: [BillingService, QuotesService, DocumentLinesService],
})
export class BillingModule {}
