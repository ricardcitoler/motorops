import type { NotificationLocale, NotificationType } from '@motorops/shared';

/** Texts of the default templates (email) created in each workshop. The workshop edits them afterwards. */
export const DEFAULT_TEMPLATES: Record<NotificationType, { rule: string } & Record<NotificationLocale, { name: string; subject: string; body: string }>> = {
  INVOICE_ISSUED: {
    rule: 'Factura emitida',
    es: {
      name: 'Factura emitida',
      subject: 'Factura {{invoiceNumber}} de {{workshopName}}',
      body: 'Hola, {{customerName}}:\n\nTe enviamos adjunta la factura {{invoiceNumber}}, por un importe de {{invoiceTotal}}. Vence el {{invoiceDueDate}}.\n\nGracias por confiar en {{workshopName}}.',
    },
    ca: {
      name: 'Factura emesa',
      subject: 'Factura {{invoiceNumber}} de {{workshopName}}',
      body: "Hola, {{customerName}}:\n\nT'enviem adjunta la factura {{invoiceNumber}}, per un import de {{invoiceTotal}}. Venç el {{invoiceDueDate}}.\n\nGràcies per confiar en {{workshopName}}.",
    },
    en: {
      name: 'Invoice issued',
      subject: 'Invoice {{invoiceNumber}} from {{workshopName}}',
      body: 'Hello {{customerName}},\n\nPlease find attached invoice {{invoiceNumber}}, for {{invoiceTotal}}. It is due on {{invoiceDueDate}}.\n\nThank you for choosing {{workshopName}}.',
    },
  },
  INVOICE_OVERDUE: {
    rule: 'Factura vencida',
    es: {
      name: 'Factura vencida',
      subject: 'Recordatorio de pago de la factura {{invoiceNumber}}',
      body: 'Hola, {{customerName}}:\n\nLa factura {{invoiceNumber}} venció el {{invoiceDueDate}} y nos consta un importe pendiente de {{invoicePending}}. Te la adjuntamos de nuevo por si la necesitas.\n\nSi ya la has pagado, no hagas caso de este mensaje. Y si hay algún problema, contesta a este correo y lo vemos.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Factura vençuda',
      subject: 'Recordatori de pagament de la factura {{invoiceNumber}}',
      body: "Hola, {{customerName}}:\n\nLa factura {{invoiceNumber}} va vèncer el {{invoiceDueDate}} i ens consta un import pendent de {{invoicePending}}. Te l'adjuntem de nou per si la necessites.\n\nSi ja l'has pagada, no facis cas d'aquest missatge. I si hi ha cap problema, respon aquest correu i ho mirem.\n\n{{workshopName}}",
    },
    en: {
      name: 'Invoice overdue',
      subject: 'Payment reminder for invoice {{invoiceNumber}}',
      body: 'Hello {{customerName}},\n\nInvoice {{invoiceNumber}} was due on {{invoiceDueDate}} and our records show {{invoicePending}} still to pay. We attach it again in case you need it.\n\nIf you have already paid it, please ignore this message. And if there is any problem, reply to this email and we will look into it.\n\n{{workshopName}}',
    },
  },
  QUOTE_SENT: {
    rule: 'Presupuesto enviado',
    es: {
      name: 'Presupuesto enviado',
      subject: 'Presupuesto para tu {{vehicle}} ({{plate}})',
      body: 'Hola, {{customerName}}:\n\nYa tienes el presupuesto {{quoteVersion}} de la {{workOrderCode}} para tu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA incluido. Es válido hasta el {{quoteValidUntil}}.\n\nPuedes verlo y aceptarlo aquí:\n{{quoteUrl}}\n\nSi tienes dudas, contesta a este correo o llámanos.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Pressupost enviat',
      subject: 'Pressupost per al teu {{vehicle}} ({{plate}})',
      body: "Hola, {{customerName}}:\n\nJa tens el pressupost {{quoteVersion}} de l'{{workOrderCode}} per al teu {{vehicle}} ({{plate}}): {{quoteTotal}}, IVA inclòs. És vàlid fins al {{quoteValidUntil}}.\n\nPots veure'l i acceptar-lo aquí:\n{{quoteUrl}}\n\nSi tens dubtes, respon aquest correu o truca'ns.\n\n{{workshopName}}",
    },
    en: {
      name: 'Quote sent',
      subject: 'Quote for your {{vehicle}} ({{plate}})',
      body: 'Hello {{customerName}},\n\nYour quote {{quoteVersion}} of {{workOrderCode}} for your {{vehicle}} ({{plate}}) is ready: {{quoteTotal}}, VAT included. It is valid until {{quoteValidUntil}}.\n\nYou can view it and accept it here:\n{{quoteUrl}}\n\nIf you have any questions, reply to this email or call us.\n\n{{workshopName}}',
    },
  },
  VEHICLE_READY: {
    rule: 'Vehículo listo',
    es: {
      name: 'Vehículo listo',
      subject: 'Tu {{vehicle}} ya está listo',
      body: 'Hola, {{customerName}}:\n\nHemos terminado los trabajos de la {{workOrderCode}}. Tu {{vehicle}} ({{plate}}) ya está listo para recoger en {{workshopAddress}}.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Vehicle llest',
      subject: 'El teu {{vehicle}} ja està llest',
      body: "Hola, {{customerName}}:\n\nHem acabat els treballs de l'{{workOrderCode}}. El teu {{vehicle}} ({{plate}}) ja està llest per recollir a {{workshopAddress}}.\n\n{{workshopName}}",
    },
    en: {
      name: 'Vehicle ready',
      subject: 'Your {{vehicle}} is ready',
      body: 'Hello {{customerName}},\n\nWe have finished the work in {{workOrderCode}}. Your {{vehicle}} ({{plate}}) is ready to collect at {{workshopAddress}}.\n\n{{workshopName}}',
    },
  },
  APPOINTMENT_CONFIRMED: {
    rule: 'Confirmación de cita',
    es: {
      name: 'Confirmación de cita',
      subject: 'Cita confirmada el {{appointmentDate}}',
      body: 'Hola, {{customerName}}:\n\nTe confirmamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}.\nMotivo: {{appointmentReason}}\n\nSi no puedes venir, avísanos.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Confirmació de cita',
      subject: 'Cita confirmada el {{appointmentDate}}',
      body: "Hola, {{customerName}}:\n\nEt confirmem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}.\nMotiu: {{appointmentReason}}\n\nSi no pots venir, avisa'ns.\n\n{{workshopName}}",
    },
    en: {
      name: 'Appointment confirmation',
      subject: 'Appointment confirmed for {{appointmentDate}}',
      body: 'Hello {{customerName}},\n\nWe confirm the appointment for your {{vehicle}} ({{plate}}) on {{appointmentDate}} at {{appointmentTime}}.\nReason: {{appointmentReason}}\n\nIf you cannot come, please let us know.\n\n{{workshopName}}',
    },
  },
  APPOINTMENT_REMINDER: {
    rule: 'Recordatorio de cita',
    es: {
      name: 'Recordatorio de cita',
      subject: 'Te esperamos el {{appointmentDate}} a las {{appointmentTime}}',
      body: 'Hola, {{customerName}}:\n\nTe recordamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}, en {{workshopAddress}}.\nMotivo: {{appointmentReason}}\n\nSi no puedes venir, avísanos y buscamos otro día.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Recordatori de cita',
      subject: "T'esperem el {{appointmentDate}} a les {{appointmentTime}}",
      body: "Hola, {{customerName}}:\n\nEt recordem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}, a {{workshopAddress}}.\nMotiu: {{appointmentReason}}\n\nSi no pots venir, avisa'ns i busquem un altre dia.\n\n{{workshopName}}",
    },
    en: {
      name: 'Appointment reminder',
      subject: 'See you on {{appointmentDate}} at {{appointmentTime}}',
      body: 'Hello {{customerName}},\n\nThis is a reminder of the appointment for your {{vehicle}} ({{plate}}) on {{appointmentDate}} at {{appointmentTime}}, at {{workshopAddress}}.\nReason: {{appointmentReason}}\n\nIf you cannot come, let us know and we will find another day.\n\n{{workshopName}}',
    },
  },
  ITV_DUE: {
    rule: 'ITV próxima a vencer',
    es: {
      name: 'ITV próxima a vencer',
      subject: 'La ITV de tu {{vehicle}} vence el {{dueDate}}',
      body: 'Hola, {{customerName}}:\n\nLa ITV de tu {{vehicle}} ({{plate}}) vence el {{dueDate}}. Si quieres, lo revisamos antes para que la pase sin sorpresas: contesta a este correo o llámanos y te damos cita.\n\n{{workshopName}}',
    },
    ca: {
      name: 'ITV a punt de vèncer',
      subject: 'La ITV del teu {{vehicle}} venç el {{dueDate}}',
      body: "Hola, {{customerName}}:\n\nLa ITV del teu {{vehicle}} ({{plate}}) venç el {{dueDate}}. Si vols, el revisem abans perquè la passi sense sorpreses: respon aquest correu o truca'ns i et donem cita.\n\n{{workshopName}}",
    },
    en: {
      name: 'ITV inspection due soon',
      subject: 'The ITV inspection of your {{vehicle}} is due on {{dueDate}}',
      body: 'Hello {{customerName}},\n\nThe ITV roadworthiness inspection of your {{vehicle}} ({{plate}}) is due on {{dueDate}}. If you like, we can check it beforehand so that it passes without surprises: reply to this email or call us and we will give you an appointment.\n\n{{workshopName}}',
    },
  },
  SERVICE_DUE: {
    rule: 'Próxima revisión',
    es: {
      name: 'Próxima revisión',
      subject: 'A tu {{vehicle}} le toca revisión el {{dueDate}}',
      body: 'Hola, {{customerName}}:\n\nA tu {{vehicle}} ({{plate}}) le toca la próxima revisión el {{dueDate}}. Contesta a este correo o llámanos y te damos cita.\n\n{{workshopName}}',
    },
    ca: {
      name: 'Propera revisió',
      subject: 'Al teu {{vehicle}} li toca revisió el {{dueDate}}',
      body: "Hola, {{customerName}}:\n\nAl teu {{vehicle}} ({{plate}}) li toca la propera revisió el {{dueDate}}. Respon aquest correu o truca'ns i et donem cita.\n\n{{workshopName}}",
    },
    en: {
      name: 'Next service',
      subject: 'Your {{vehicle}} is due a service on {{dueDate}}',
      body: 'Hello {{customerName}},\n\nYour {{vehicle}} ({{plate}}) is due its next service on {{dueDate}}. Reply to this email or call us and we will give you an appointment.\n\n{{workshopName}}',
    },
  },
};

/**
 * Lead time and time slot each reminder's rule starts with: appointment, one day; MOT, 30 days; service, 15 days. Claiming
 * a payment is up to the workshop: its rule (3 days after falling due) starts disabled.
 */
export const DEFAULT_REMINDERS: Partial<Record<NotificationType, { trigger: 'BEFORE' | 'AFTER'; offsetMinutes: number; sendFrom: string; sendUntil: string; skipWeekends?: boolean; enabled?: boolean }>> = {
  APPOINTMENT_REMINDER: { trigger: 'BEFORE', offsetMinutes: 24 * 60, sendFrom: '09:00', sendUntil: '20:00' },
  ITV_DUE: { trigger: 'BEFORE', offsetMinutes: 30 * 24 * 60, sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true },
  SERVICE_DUE: { trigger: 'BEFORE', offsetMinutes: 15 * 24 * 60, sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true },
  INVOICE_OVERDUE: { trigger: 'AFTER', offsetMinutes: 3 * 24 * 60, sendFrom: '09:00', sendUntil: '20:00', skipWeekends: true, enabled: false },
};

/**
 * Default WhatsApp templates (ADR 0009). Types that have one use WhatsApp as the main channel and email
 * as fallback; the rest (invoice, quote sent) go by email. Short texts (1,024-character limit) and without
 * sensitive data: no tax ID, full address or IBAN.
 */
export const DEFAULT_WHATSAPP_TEMPLATES: Partial<Record<NotificationType, Record<NotificationLocale, { name: string; body: string }>>> = {
  APPOINTMENT_CONFIRMED: {
    es: {
      name: 'Confirmación de cita (WhatsApp)',
      body: 'Hola, {{customerName}}. Te confirmamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}. Si no puedes venir, llámanos, por favor. {{workshopName}}',
    },
    ca: {
      name: 'Confirmació de cita (WhatsApp)',
      body: "Hola, {{customerName}}. Et confirmem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}. Si no pots venir, truca'ns, si us plau. {{workshopName}}",
    },
    en: {
      name: 'Appointment confirmation (WhatsApp)',
      body: 'Hello {{customerName}}. We confirm the appointment for your {{vehicle}} ({{plate}}) on {{appointmentDate}} at {{appointmentTime}}. If you cannot come, please call us. {{workshopName}}',
    },
  },
  VEHICLE_READY: {
    es: {
      name: 'Vehículo listo (WhatsApp)',
      body: 'Hola, {{customerName}}. Tu {{vehicle}} ({{plate}}) ya está listo para recoger ({{workOrderCode}}). {{workshopName}}',
    },
    ca: {
      name: 'Vehicle llest (WhatsApp)',
      body: 'Hola, {{customerName}}. El teu {{vehicle}} ({{plate}}) ja està llest per recollir ({{workOrderCode}}). {{workshopName}}',
    },
    en: {
      name: 'Vehicle ready (WhatsApp)',
      body: 'Hello {{customerName}}. Your {{vehicle}} ({{plate}}) is ready to collect ({{workOrderCode}}). {{workshopName}}',
    },
  },
  APPOINTMENT_REMINDER: {
    es: {
      name: 'Recordatorio de cita (WhatsApp)',
      body: 'Hola, {{customerName}}. Te recordamos la cita para tu {{vehicle}} ({{plate}}) el {{appointmentDate}} a las {{appointmentTime}}. Si no puedes venir, llámanos, por favor. {{workshopName}}',
    },
    ca: {
      name: 'Recordatori de cita (WhatsApp)',
      body: "Hola, {{customerName}}. Et recordem la cita per al teu {{vehicle}} ({{plate}}) el {{appointmentDate}} a les {{appointmentTime}}. Si no pots venir, truca'ns, si us plau. {{workshopName}}",
    },
    en: {
      name: 'Appointment reminder (WhatsApp)',
      body: 'Hello {{customerName}}. This is a reminder of the appointment for your {{vehicle}} ({{plate}}) on {{appointmentDate}} at {{appointmentTime}}. If you cannot come, please call us. {{workshopName}}',
    },
  },
  ITV_DUE: {
    es: {
      name: 'ITV próxima a vencer (WhatsApp)',
      body: 'Hola, {{customerName}}. La ITV de tu {{vehicle}} ({{plate}}) vence el {{dueDate}}. Si quieres que lo revisemos antes, llámanos y te damos cita. {{workshopName}}',
    },
    ca: {
      name: 'ITV a punt de vèncer (WhatsApp)',
      body: "Hola, {{customerName}}. La ITV del teu {{vehicle}} ({{plate}}) venç el {{dueDate}}. Si vols que el revisem abans, truca'ns i et donem cita. {{workshopName}}",
    },
    en: {
      name: 'ITV inspection due soon (WhatsApp)',
      body: 'Hello {{customerName}}. The ITV inspection of your {{vehicle}} ({{plate}}) is due on {{dueDate}}. If you would like us to check it beforehand, call us and we will give you an appointment. {{workshopName}}',
    },
  },
  SERVICE_DUE: {
    es: {
      name: 'Próxima revisión (WhatsApp)',
      body: 'Hola, {{customerName}}. A tu {{vehicle}} ({{plate}}) le toca la próxima revisión el {{dueDate}}. Llámanos y te damos cita. {{workshopName}}',
    },
    ca: {
      name: 'Propera revisió (WhatsApp)',
      body: "Hola, {{customerName}}. Al teu {{vehicle}} ({{plate}}) li toca la propera revisió el {{dueDate}}. Truca'ns i et donem cita. {{workshopName}}",
    },
    en: {
      name: 'Next service (WhatsApp)',
      body: 'Hello {{customerName}}. Your {{vehicle}} ({{plate}}) is due its next service on {{dueDate}}. Call us and we will give you an appointment. {{workshopName}}',
    },
  },
};
