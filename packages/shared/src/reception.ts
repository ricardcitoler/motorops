import * as z from 'zod';
import { createCustomerSchema } from './customers.js';
import { vehicleIssue, vehicleObject } from './vehicles.js';
import { createWorkOrderSchema } from './work-orders.js';

// Reception: customer, vehicle and work order in a single step.

/** A vehicle of the workshop (`vehicleId`) or a new one (`vehicle`); and its owner, chosen (`customerId`) or new (`customer`), if it has none yet. */
export const receptionSchema = createWorkOrderSchema
  .omit({ vehicleId: true, appointmentId: true })
  .extend({
    vehicleId: z.uuid().nullish(),
    vehicle: vehicleObject.pick({ kind: true, plate: true, vin: true, make: true, model: true, year: true }).nullish(),
    customerId: z.uuid().nullish(),
    customer: createCustomerSchema.pick({ name: true, taxId: true, phone: true, email: true }).nullish(),
  })
  .superRefine((r, ctx) => {
    if (!r.vehicleId === !r.vehicle) ctx.addIssue({ code: 'custom', path: ['vehicle'], message: 'Give a vehicle of the workshop or the details of a new one' });
    if (r.customerId && r.customer) ctx.addIssue({ code: 'custom', path: ['customerId'], message: 'Choose a customer or add a new one, not both' });
    if (!r.vehicle) return;
    const issue = vehicleIssue(r.vehicle);
    if (issue) ctx.addIssue({ code: 'custom', path: ['vehicle', issue.path], message: issue.message });
    if (!r.customerId && !r.customer) ctx.addIssue({ code: 'custom', path: ['customerId'], message: 'Choose the customer or add a new one' });
  });
export type ReceptionInput = z.infer<typeof receptionSchema>;
