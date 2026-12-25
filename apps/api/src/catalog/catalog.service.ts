import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { Prisma } from '@motorops/db';
import {
  can,
  capacityAt,
  type CatalogModelDetailDto,
  type CatalogModelDto,
  type CatalogQuery,
  type CreateCatalogModelInput,
  type CreateCatalogNoteInput,
  type Page,
  type UpdateCatalogModelInput,
} from '@motorops/shared';
import { fromDate, toDate } from '../database/dates.js';
import { orderOf, type SortMap } from '../database/list-query.js';
import { PrismaService } from '../database/prisma.service.js';
import { BASE_CATALOG } from './base-catalog.js';

type Model = Prisma.CatalogModelGetPayload<object>;
type Note = Prisma.CatalogNoteGetPayload<{ include: typeof noteInclude }>;
const noteInclude = { author: { select: { name: true } }, model: { select: { brand: true, series: true } } } satisfies Prisma.CatalogNoteInclude;

const SORTS: SortMap<Prisma.CatalogModelOrderByWithRelationInput> = {
  model: (dir) => [{ brand: dir }, { model: dir }],
  type: (dir) => [{ type: dir }, { capacityKg: 'asc' }],
  capacityKg: (dir) => [{ capacityKg: dir }, { brand: 'asc' }, { model: 'asc' }],
  maxLiftMm: (dir) => [{ maxLiftMm: { sort: dir, nulls: 'last' } }, { capacityKg: 'asc' }],
  aisleMm: (dir) => [{ aisleMm: { sort: dir, nulls: 'last' } }, { capacityKg: 'asc' }],
};

/** Its own and those that apply to its whole range. */
const applies = (note: Note, m: Model) => note.modelId === m.id || (note.wholeSeries && m.series !== null && note.model.brand === m.brand && note.model.series === m.series);

@Injectable()
export class CatalogService {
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

  private key(id: string) {
    return { organizationId_id: { organizationId: this.user.organizationId, id } };
  }

  /** With no order requested, from lowest to highest capacity: the first is the closest fit to what is being looked for. */
  async list(query: CatalogQuery): Promise<Page<CatalogModelDto>> {
    const { page, pageSize, q, brand, type, power, environment, loadKg, liftMm, aisleMm } = query;
    // Each word can be in a different field: "Heli CPD15SQ" is the make and the model.
    const words = (q ?? '').split(/\s+/).filter(Boolean).map((word) => ({ contains: word, mode: 'insensitive' as const }));
    const where: Prisma.CatalogModelWhereInput = {
      organizationId: this.user.organizationId,
      ...(brand && { brand: { equals: brand, mode: 'insensitive' } }),
      ...(type && { type }),
      ...(power && { power }),
      ...(environment && { environment: { in: [environment, 'BOTH'] } }),
      ...(loadKg && { capacityKg: { gte: loadKg } }),
      ...(liftMm && { maxLiftMm: { gte: liftMm } }),
      ...(aisleMm && { aisleMm: { lte: aisleMm } }),
      AND: words.map((w) => ({ OR: [{ brand: w }, { series: w }, { model: w }, { specs: w }, { notes: { some: { text: w } } }] })),
    };
    if (loadKg && liftMm) {
      // ponytail: residual capacity is text and is compared here, not in SQL; a catalogue is a few hundred models.
      const rows = await this.db.catalogModel.findMany({ where, select: { id: true, residualLoads: true } });
      where.id = { in: rows.filter((r) => (capacityAt(r, liftMm) ?? Infinity) >= loadKg).map((r) => r.id) };
    }
    const [items, total] = await this.db.$transaction([
      this.db.catalogModel.findMany({
        where,
        orderBy: [...orderOf(SORTS, query, [{ capacityKg: 'asc' }, { brand: 'asc' }, { model: 'asc' }]), { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.catalogModel.count({ where }),
    ]);
    const notes = await this.notesFor(items);
    return { items: items.map((m) => this.dto(m, notes)), total, page, pageSize };
  }

  async brands(): Promise<string[]> {
    const rows = await this.db.catalogModel.findMany({ where: { organizationId: this.user.organizationId }, distinct: ['brand'], select: { brand: true }, orderBy: { brand: 'asc' } });
    return rows.map((r) => r.brand);
  }

  async get(id: string): Promise<CatalogModelDetailDto> {
    const m = await this.find(id);
    const same = (value: string) => ({ equals: value, mode: 'insensitive' as const });
    const [notes, machines] = await Promise.all([
      this.notesFor([m]),
      can(this.user, 'fleet.view')
        ? this.db.machine.findMany({ where: { organizationId: m.organizationId, make: same(m.brand), model: same(m.model), status: { notIn: ['SOLD', 'RETIRED'] } }, select: { id: true, code: true, status: true }, orderBy: { code: 'asc' } })
        : [],
    ]);
    return { ...this.dto(m, notes), machines };
  }

  async create(input: CreateCatalogModelInput) {
    const m = await this.db.catalogModel.create({ data: { ...input, checkedOn: toDate(input.checkedOn), organizationId: this.user.organizationId } });
    return this.dto(m, []);
  }

  async update(id: string, { checkedOn, ...input }: UpdateCatalogModelInput) {
    await this.find(id);
    const m = await this.db.catalogModel.update({ where: this.key(id), data: { ...input, ...(checkedOn && { checkedOn: toDate(checkedOn) }) } });
    return this.dto(m, await this.notesFor([m]));
  }

  /** Its notes go with it, except those for the whole range, which move to another model in the range. */
  async remove(id: string) {
    const { organizationId, brand, series } = await this.find(id);
    await this.db.$transaction(async (tx) => {
      const sibling = series && (await tx.catalogModel.findFirst({ where: { organizationId, brand, series, id: { not: id } }, select: { id: true } }));
      if (sibling) await tx.catalogNote.updateMany({ where: { organizationId, modelId: id, wholeSeries: true }, data: { modelId: sibling.id } });
      await tx.catalogModel.delete({ where: { organizationId_id: { organizationId, id } } });
    });
  }

  async loadBase(): Promise<{ created: number }> {
    const { organizationId } = this.user;
    const { count } = await this.db.catalogModel.createMany({
      data: BASE_CATALOG.map((m) => ({ ...m, checkedOn: toDate(m.checkedOn), organizationId })),
      skipDuplicates: true,
    });
    return { created: count };
  }

  /**
   * The workshop's criteria in sentences, latest first, for the assistant: it decides which is relevant.
   * ponytail: the 40 most recent go; with more they would have to be chosen by what is asked.
   */
  async criteria(): Promise<string[]> {
    const notes = await this.db.catalogNote.findMany({
      where: { organizationId: this.user.organizationId },
      include: { model: { select: { brand: true, series: true, model: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 40,
    });
    return notes.map(({ kind, text, wholeSeries, model: m }) => `${kind === 'RECOMMEND' ? 'Recomendar' : 'No recomendar'} ${m.brand} ${wholeSeries && m.series ? `${m.series} (toda la gama)` : m.model}: ${text}`);
  }

  async addNote(modelId: string, input: CreateCatalogNoteInput) {
    this.checkSeries(await this.find(modelId), input);
    const { organizationId, id: authorUserId } = this.user;
    const note = await this.db.catalogNote.create({ data: { ...input, modelId, organizationId, authorUserId }, include: noteInclude });
    return this.noteDto(note);
  }

  /** Whoever changes it becomes its signatory. */
  async updateNote(id: string, input: CreateCatalogNoteInput) {
    this.checkSeries((await this.findNote(id)).model, input);
    const note = await this.db.catalogNote.update({ where: this.key(id), data: { ...input, authorUserId: this.user.id }, include: noteInclude });
    return this.noteDto(note);
  }

  async removeNote(id: string) {
    await this.findNote(id);
    await this.db.catalogNote.delete({ where: this.key(id) });
  }

  private checkSeries({ series }: { series: string | null }, { wholeSeries }: CreateCatalogNoteInput) {
    if (wholeSeries && !series) throw new ConflictException('The model has no range: give it one to add a note to all of it');
  }

  private async find(id: string) {
    const m = await this.db.catalogModel.findUnique({ where: this.key(id) });
    if (!m) throw new NotFoundException('Model not found in the catalogue');
    return m;
  }

  private async findNote(id: string) {
    const note = await this.db.catalogNote.findUnique({ where: this.key(id), include: noteInclude });
    if (!note) throw new NotFoundException('Note not found');
    return note;
  }

  private notesFor(models: Model[]): Promise<Note[]> {
    const { organizationId } = this.user;
    return this.db.catalogNote.findMany({
      where: {
        organizationId,
        OR: [{ modelId: { in: models.map((m) => m.id) } }, { wholeSeries: true, model: { OR: models.map((m) => ({ brand: m.brand, series: m.series ?? '' })) } }],
      },
      include: noteInclude,
      orderBy: { createdAt: 'asc' },
    });
  }

  private noteDto = (n: Note) => ({ id: n.id, kind: n.kind, text: n.text, wholeSeries: n.wholeSeries, authorName: n.author.name, updatedAt: n.updatedAt.toISOString() });

  private dto(m: Model, notes: Note[]): CatalogModelDto {
    const { organizationId: _org, createdAt: _created, updatedAt: _updated, checkedOn, ...fields } = m;
    return { ...fields, checkedOn: fromDate(checkedOn), notes: notes.filter((n) => applies(n, m)).map(this.noteDto) };
  }
}
