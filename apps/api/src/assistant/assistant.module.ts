import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { Authenticate } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { McpModule } from '@nestjs/mcp';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import type { AuthUser } from '../auth/auth-user.js';
import { BillingModule } from '../billing/billing.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { EmployeesModule } from '../employees/employees.module.js';
import { FleetModule } from '../fleet/fleet.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PurchasingModule } from '../purchasing/purchasing.module.js';
import { SearchModule } from '../search/search.module.js';
import { VehiclesModule } from '../vehicles/vehicles.module.js';
import { WorkOrdersModule } from '../work-orders/work-orders.module.js';
import { AiProviders } from './ai-providers.js';
import { AiSettingsService } from './ai-settings.service.js';
import { AssistantController, GUIDELINES } from './assistant.controller.js';
import { AssistantPolicy } from './assistant.policy.js';
import { AssistantTools, toolsFor, type ToolName } from './assistant.tools.js';
import { ChangesService } from './changes.service.js';
import { ChatsService } from './chats.service.js';
import { McpKeyAuth, McpKeysService } from './mcp-keys.js';

@Module({
  imports: [AnalyticsModule, AppointmentsModule, BillingModule, CatalogModule, CustomersModule, EmployeesModule, FleetModule, InventoryModule, PurchasingModule, SearchModule, VehiclesModule, WorkOrdersModule],
  providers: [AssistantTools, AssistantPolicy, ChangesService],
  exports: [AssistantPolicy, ChangesService],
})
export class AssistantToolsModule {}

const webUrl = () => process.env.WEB_ORIGIN ?? 'http://localhost:3000';

@Module({
  imports: [
    AnalyticsModule,
    AssistantToolsModule,
    // The model is each workshop's own and is passed on every call: this one never answers, but the module requires one.
    AiModule.forRoot({ models: { default: createOpenAICompatible({ name: 'none', baseURL: 'http://127.0.0.1:9' })('none') }, include: [AssistantToolsModule] }),
    McpModule.forRoot({
      name: 'motorops',
      title: 'MotorOps',
      version: '1.0.0',
      path: 'mcp',
      include: [AssistantToolsModule],
      instructions: () => `Datos y manual de MotorOps, el programa de gestión de un taller mecánico, vistos con los permisos de la persona que ha conectado esta aplicación.

- ${GUIDELINES}
- Los \`path\` son rutas de ${webUrl()}.
- Una propuesta de propose_change se revisa y se guarda en ${webUrl()}/mi-cuenta#cambios: da siempre ese enlace a la persona.`,
      // Only what this person can use is offered.
      filter: ({ tools }, { request }) => {
        const mine = toolsFor((request as { user?: AuthUser } | undefined)?.user ?? null);
        return { tools: tools.filter((t) => mine.includes(t.name as ToolName)) };
      },
      // The web app's cookie is not valid here: only a personal key.
      decorators: [Authenticate({ providers: [McpKeyAuth] }), Can(AssistantPolicy, 'use')],
    }),
  ],
  controllers: [AssistantController],
  providers: [AiSettingsService, AiProviders, ChatsService, McpKeyAuth, McpKeysService],
})
export class AssistantModule {}
