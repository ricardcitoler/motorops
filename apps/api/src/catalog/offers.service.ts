import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  dateInZone,
  MACHINE_OFFER_DAYS,
  machineOfferCode,
  periodFor,
  type CreateMachineOfferInput,
  type EmailMachineOfferInput,
  type MachineOfferContactInput,
  type MachineOfferDto,
  type MachineOfferLineInput,
  type MachineOfferQuery,
  type MachineOfferStatus,
  type MachineOfferSummaryDto,
  type MarkMachineOfferSentInput,
  type Page,
  type SkipReason,
  type UpdateMachineOfferInput,
} from '@motorops/shared';
import { inRange, orderOf, type SortMap } from '../database/list-query.js';
import { PrismaService } from '../database/prisma.service.js';
import { renderOfferPdf } from './offer-pdf.js';

type Tx = Prisma.TransactionClient;

const omit = { pdf: true } as const;
const summaryInclude = {
  customer: { select: { name: true, email: true, phone: true } },
  createdBy: { select: { name: true } },
  lines: { include: { model: true }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.MachineOfferInclude;
const detailInclude = {
  ...summaryInclude,
  contacts: { include: { createdBy: { select: { name: true } } }, orderBy: { createdAt: 'desc' } },
  messages: { orderBy: { createdAt: 'desc' }, take: 10 },
} as const satisfies Prisma.MachineOfferInclude;

const SORTS: SortMap<Prisma.MachineOfferOrderByWithRelationInput> = {
  code: (dir) => [{ number: dir }],
  customer: (dir) => [{ customer: { name: dir } }, { number: 'desc' }],
  validUntil: (dir) => [{ validUntil: dir }, { number: 'desc' }],
  nextContactOn: (dir) => [{ nextContactOn: { sort: dir, nulls: 'last' } }, { number: 'desc' }],
};

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const fromDate = (date: Date) => date.toISOString().slice(0, 10);

/** Offers of catalogue machines: draft, sending with its PDF, follow-up and answer. See docs/adr/0069. */
@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get db() {
    return this.prisma.client;
  }

  /** Today in the workshop's time zone. */
  private async today() {
    const { timezone } = await this.db.organization.findUniqueOrThrow({ where: { id: this.user.organizationId }, select: { timezone: true } });
    return dateInZone(new Date(), timezone);
  }

  async list(query: MachineOfferQuery): Promise<Page<MachineOfferSummaryDto>> {
    const { page, pageSize, q, customerId, status, due } = query;
    const today = await this.today();
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    const code = q ? /^(?:OM-?)?0*(\d{1,9})$/i.exec(q.trim()) : null;
    const where: Prisma.MachineOfferWhereInput = {
      organizationId: this.user.organizationId,
      ...(customerId && { customerId }),
      createdAt: inRange(query),
      AND: [
        ...(status === 'SENT' ? [{ status, validUntil: { gte: toDate(today) } }] : status === 'EXPIRED' ? [{ status: 'SENT' as const, validUntil: { lt: toDate(today) } }] : status ? [{ status }] : []),
        ...(due ? [{ status: { in: ['DRAFT' as const, 'SENT' as const] }, nextContactOn: { lte: toDate(today) } }] : []),
        ...(q
          ? [
              {
                OR: [
                  ...(code ? [{ number: Number(code[1]) }] : []),
                  { customer: { name: contains } },
                  { lines: { some: { model: { OR: [{ brand: contains }, { model: contains }] } } } },
                ],
              },
            ]
          : []),
      ],
    };
    const [rows, total] = await this.db.$transaction([
      this.db.machineOffer.findMany({ where, omit, include: summaryInclude, orderBy: orderOf(SORTS, query, [{ number: 'desc' }]), skip: (page - 1) * pageSize, take: pageSize }),
      this.db.machineOffer.count({ where }),
    ]);
    return { items: rows.map((o) => toSummary(o, today)), total, page, pageSize };
  }

  async get(id: string): Promise<MachineOfferDto> {
    const [o, today] = await Promise.all([
      this.db.machineOffer.findUnique({ where: { organizationId_id: { organizationId: this.user.organizationId, id } }, omit, include: detailInclude }),
      this.today(),
    ]);
    if (!o) throw new NotFoundException('Offer not found');
    return {
      ...toSummary(o, today),
      customerEmail: o.customer.email,
      customerPhone: o.customer.phone,
      notes: o.notes,
      decidedAt: o.decidedAt?.toISOString() ?? null,
      decisionNote: o.decisionNote,
      lines: o.lines.map((l) => ({
        id: l.id,
        modelId: l.modelId,
        model: `${l.model.brand} ${l.model.model}`,
        catalogType: l.model.type,
        type: l.type,
        quantity: l.quantity,
        amount: l.amount.toFixed(2),
        billingPeriod: l.billingPeriod,
        months: l.months,
        includesMaintenance: l.includesMaintenance,
        details: l.details,
      })),
      contacts: o.contacts.map((c) => ({ id: c.id, text: c.text, authorName: c.createdBy.name, at: c.createdAt.toISOString() })),
      emails: o.messages.map((m) => ({ id: m.id, to: m.to, status: m.status, skipReason: m.skipReason as SkipReason | null, at: (m.sentAt ?? m.createdAt).toISOString() })),
    };
  }

  async create(input: CreateMachineOfferInput) {
    const { customerId, validUntil, notes, ...line } = input;
    await Promise.all([this.assertCustomer(customerId), this.assertModel(line.modelId)]);
    const id = await this.db.$transaction((tx) => this.insert(tx, { customerId, notes, validUntil }, [lineData(line)]));
    return this.get(id);
  }

  async duplicate(id: string) {
    const offer = await this.db.machineOffer.findUnique({
      where: { organizationId_id: { organizationId: this.user.organizationId, id } },
      omit,
      include: { lines: { orderBy: { position: 'asc' }, omit: { id: true, organizationId: true, offerId: true, position: true } } },
    });
    if (!offer) throw new NotFoundException('Offer not found');
    return this.get(await this.db.$transaction((tx) => this.insert(tx, offer, offer.lines)));
  }

  private async insert(tx: Tx, offer: { customerId: string; notes?: string | null; validUntil?: string | Date | null }, lines: Omit<Prisma.MachineOfferLineCreateManyOfferInput, 'position'>[]) {
    const { organizationId, id: createdById } = this.user;
    const { machineOfferSeq: number, timezone } = await tx.organization.update({ where: { id: organizationId }, data: { machineOfferSeq: { increment: 1 } }, select: { machineOfferSeq: true, timezone: true } });
    // A copy does not inherit the validity: it starts counting today.
    const validUntil = typeof offer.validUntil === 'string' ? toDate(offer.validUntil) : new Date(toDate(dateInZone(new Date(), timezone)).getTime() + MACHINE_OFFER_DAYS * 86_400_000);
    const { id } = await tx.machineOffer.create({ data: { organizationId, number, customerId: offer.customerId, notes: offer.notes, validUntil, createdById }, select: { id: true } });
    await tx.machineOfferLine.createMany({ data: lines.map((l, position) => ({ ...l, organizationId, offerId: id, position })) });
    return id;
  }

  async update(id: string, { validUntil, ...input }: UpdateMachineOfferInput) {
    if (input.customerId) await this.assertCustomer(input.customerId);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT']);
      await tx.machineOffer.update({ where: this.key(id), data: { ...input, ...(validUntil && { validUntil: toDate(validUntil) }) }, select: { id: true } });
    });
    return this.get(id);
  }

  async remove(id: string) {
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT']);
      await tx.machineOffer.delete({ where: this.key(id), select: { id: true } });
    });
  }

  async addLine(id: string, input: MachineOfferLineInput) {
    const { organizationId } = this.user;
    await this.assertModel(input.modelId);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT']);
      const { _max } = await tx.machineOfferLine.aggregate({ where: { organizationId, offerId: id }, _max: { position: true } });
      await tx.machineOfferLine.create({ data: { ...lineData(input), organizationId, offerId: id, position: (_max.position ?? -1) + 1 } });
    });
    return this.get(id);
  }

  async updateLine(id: string, lineId: string, input: MachineOfferLineInput) {
    await this.assertModel(input.modelId);
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT']);
      const { count } = await tx.machineOfferLine.updateMany({ where: { organizationId: this.user.organizationId, offerId: id, id: lineId }, data: lineData(input) });
      if (!count) throw new NotFoundException('Machine not found in the offer');
    });
    return this.get(id);
  }

  async removeLine(id: string, lineId: string) {
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT']);
      const { count } = await tx.machineOfferLine.deleteMany({ where: { organizationId: this.user.organizationId, offerId: id, id: lineId } });
      if (!count) throw new NotFoundException('Machine not found in the offer');
    });
    return this.get(id);
  }

  /** Sends it to the customer with its PDF (it goes out through the worker). One already sent and valid is sent again exactly as it went out. */
  async email(id: string, input: EmailMachineOfferInput) {
    const { organizationId } = this.user;
    await this.db.$transaction(async (tx) => {
      const offer = await this.lock(tx, id);
      // A retry of the same action does not send another email.
      const dedupeKey = `MACHINE_OFFER:${id}:${input.idempotencyKey}`;
      if (await tx.messageDelivery.count({ where: { organizationId, dedupeKey } })) return;
      const { name } = await this.send(tx, offer, input.nextContactOn, true);
      await tx.messageDelivery.create({
        data: {
          organizationId,
          channel: 'EMAIL',
          type: 'MACHINE_OFFER',
          machineOfferId: id,
          dedupeKey,
          to: input.to,
          subject: `Oferta ${machineOfferCode(offer.number)} de ${name}`,
          body: input.message,
          attachments: [{ type: 'MACHINE_OFFER_PDF' }],
        },
      });
    });
    return this.get(id);
  }

  /** Treats it as sent without sending anything: it was handed over in person or by other means. */
  async markSent(id: string, input: MarkMachineOfferSentInput) {
    await this.db.$transaction(async (tx) => this.send(tx, await this.lock(tx, id, ['DRAFT']), input.nextContactOn, false));
    return this.get(id);
  }

  /** Draft → sent, with the PDF stored. An empty next contact does not clear the existing one. */
  private async send(tx: Tx, offer: { id: string; number: number; status: string; validUntil: Date }, nextContactOn: string | null | undefined, again: boolean) {
    if (offer.status !== 'DRAFT' && !(again && offer.status === 'SENT')) throw new ConflictException('The offer already has an answer: make a copy to offer it again');
    const { bytes, organization, lineCount } = await this.render(tx, offer.id, true);
    if (!lineCount) throw new UnprocessableEntityException('The offer has no machines');
    if (fromDate(offer.validUntil) < dateInZone(new Date(), organization.timezone)) {
      throw new ConflictException(offer.status === 'DRAFT' ? 'Its validity has already passed: change it before sending' : 'The offer has expired: make a copy to offer it again');
    }
    await tx.machineOffer.update({
      where: this.key(offer.id),
      data: {
        ...(offer.status === 'DRAFT' && { status: 'SENT', sentAt: new Date(), pdf: new Uint8Array(bytes) }),
        ...(nextContactOn && { nextContactOn: toDate(nextContactOn) }),
      },
      select: { id: true },
    });
    return organization;
  }

  async addContact(id: string, { text, nextContactOn }: MachineOfferContactInput) {
    const { organizationId, id: createdById } = this.user;
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['DRAFT', 'SENT']);
      await tx.machineOfferContact.create({ data: { organizationId, offerId: id, text, createdById } });
      await tx.machineOffer.update({ where: this.key(id), data: { nextContactOn: nextContactOn ? toDate(nextContactOn) : null }, select: { id: true } });
    });
    return this.get(id);
  }

  /** An expired one can also be closed: the customer answers when they answer, and accepting it is up to the workshop. */
  async decide(id: string, status: 'ACCEPTED' | 'REJECTED', note?: string | null) {
    const { organizationId, id: actorUserId } = this.user;
    await this.db.$transaction(async (tx) => {
      await this.lock(tx, id, ['SENT']);
      await tx.machineOffer.update({ where: this.key(id), data: { status, decidedAt: new Date(), decisionNote: note ?? null, nextContactOn: null }, select: { id: true } });
      await tx.auditEvent.create({
        data: { organizationId, actorUserId, action: status === 'ACCEPTED' ? 'machineOffer.accept' : 'machineOffer.reject', resourceType: 'MachineOffer', resourceId: id, ...(note && { reason: note }) },
      });
    });
    return this.get(id);
  }

  /** What was sent or, if it is still a draft, how it would look. */
  async pdf(id: string) {
    const offer = await this.db.machineOffer.findUnique({ where: this.key(id), select: { number: true, pdf: true } });
    if (!offer) throw new NotFoundException('Offer not found');
    return { bytes: Buffer.from(offer.pdf ?? (await this.render(this.db, id, false)).bytes), filename: `${machineOfferCode(offer.number)}.pdf` };
  }

  private async render(tx: Tx, id: string, final: boolean) {
    const o = await tx.machineOffer.findUnique({
      where: this.key(id),
      omit,
      include: { customer: true, createdBy: { select: { name: true } }, lines: { include: { model: true }, orderBy: { position: 'asc' } }, organization: { include: { logo: { select: { data: true } } } } },
    });
    if (!o) throw new NotFoundException('Offer not found');
    const { organization } = o;
    const bytes = await renderOfferPdf({
      code: machineOfferCode(o.number),
      draft: !final,
      logo: organization.logo?.data,
      today: dateInZone(new Date(), organization.timezone),
      validUntil: fromDate(o.validUntil),
      currency: organization.currency,
      issuer: { name: organization.legalName || organization.name, taxId: organization.taxId, address: organization.address, email: organization.email },
      customer: { name: o.customer.name, taxId: o.customer.taxId, address: o.customer.billingAddress, email: o.customer.email, phone: o.customer.phone },
      contact: o.createdBy.name,
      notes: o.notes,
      lines: o.lines.map((l) => ({ ...l, amount: l.amount.toFixed(2), model: { ...l.model, checkedOn: fromDate(l.model.checkedOn) } })),
    });
    return { bytes, organization, lineCount: o.lines.length };
  }

  private key(id: string) {
    return { organizationId_id: { organizationId: this.user.organizationId, id } };
  }

  /** Locks the offer: what is sent is what is seen, even if someone else is changing it. */
  private async lock(tx: Tx, id: string, allowed?: string[]) {
    await tx.$queryRaw`SELECT id FROM "MachineOffer" WHERE "organizationId" = ${this.user.organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
    const offer = await tx.machineOffer.findUnique({ where: this.key(id), select: { id: true, number: true, status: true, validUntil: true } });
    if (!offer) throw new NotFoundException('Offer not found');
    if (allowed && !allowed.includes(offer.status)) {
      throw new ConflictException(offer.status === 'DRAFT' ? 'The offer has to be sent first' : offer.status === 'SENT' ? 'The offer has already been sent: make a copy to change it' : 'The offer already has an answer');
    }
    return offer;
  }

  private async assertCustomer(id: string) {
    if (!(await this.db.customer.count({ where: { organizationId: this.user.organizationId, id } }))) throw new NotFoundException('Customer not found');
  }

  private async assertModel(id: string) {
    if (!(await this.db.catalogModel.count({ where: { organizationId: this.user.organizationId, id } }))) throw new NotFoundException('Model not found');
  }
}

const lineData = ({ modelId, type, quantity, amount, billingPeriod, months, includesMaintenance, details }: MachineOfferLineInput) => ({
  modelId,
  type,
  quantity,
  amount,
  billingPeriod: periodFor(type, billingPeriod),
  months: months ?? null,
  includesMaintenance,
  details: details ?? null,
});

const toSummary = (o: Prisma.MachineOfferGetPayload<{ include: typeof summaryInclude; omit: typeof omit }>, today: string): MachineOfferSummaryDto => ({
  id: o.id,
  code: machineOfferCode(o.number),
  customerId: o.customerId,
  customerName: o.customer.name,
  status: offerStatus(o, today),
  machines: [...new Set(o.lines.map((l) => `${l.model.brand} ${l.model.model}`))],
  validUntil: fromDate(o.validUntil),
  sentAt: o.sentAt?.toISOString() ?? null,
  nextContactOn: o.nextContactOn && fromDate(o.nextContactOn),
  createdByName: o.createdBy.name,
  createdAt: o.createdAt.toISOString(),
});

const offerStatus = (o: { status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED'; validUntil: Date }, today: string): MachineOfferStatus => (o.status === 'SENT' && fromDate(o.validUntil) < today ? 'EXPIRED' : o.status);
