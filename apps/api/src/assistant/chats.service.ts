import { randomUUID } from 'node:crypto';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { UIMessageChunk } from 'ai';
import type { Prisma } from '@motorops/db';
import { CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, type ChatDto, type ChatInput, type ChatListDto, type ChatPartDto, type ChatSummaryDto, type ShownChartDto, type UpdateChatInput } from '@motorops/shared';
import { PrismaService } from '../database/prisma.service.js';
import { withoutNotice } from './catalog-notice.js';
import { ChangesService } from './changes.service.js';
import { canSee } from './chat-permissions.js';

const include = { owner: { select: { user: { select: { name: true } } } } } satisfies Prisma.ChatInclude;
type Row = Prisma.ChatGetPayload<{ include: typeof include }>;

const partsOf = (m: { parts: Prisma.JsonValue }) => m.parts as unknown as ChatPartDto[];
const toJson = (parts: ChatPartDto[]) => parts as unknown as Prisma.InputJsonValue;
const chartOf = (tool: string, output: unknown) => (tool === 'query_data' && (output as ShownChartDto | null)?.chart ? (output as ShownChartDto) : null);

/** Of a proposal only which one it is gets stored: its owner reads its data and whether it was saved each time. */
const changeOf = (tool: string, output: unknown) => (tool === 'propose_change' && typeof (output as { proposalId?: unknown } | null)?.proposalId === 'string' ? { proposalId: (output as { proposalId: string }).proposalId } : null);
const outputsOf = (m: Stored) => partsOf(m).flatMap((p) => (p.type !== 'text' && 'output' in p ? [{ tool: p.type.slice(5), output: p.output }] : []));

/** What is stored of a tool: charts, proposals and, for the rest, only whether they worked. */
const toolPart = (toolCallId: string, toolName: string, output: unknown, failed: boolean): ChatPartDto => {
  const part = { type: `tool-${toolName}` as const, toolCallId, input: {} };
  return failed ? { ...part, state: 'output-error', errorText: '' } : { ...part, state: 'output-available', output: chartOf(toolName, output) ?? changeOf(toolName, output) };
};

type Turn = { role: 'user' | 'assistant'; content: string };
type Stored = { role: string; parts: Prisma.JsonValue };
/**
 * What the model is reminded of. The charts and proposals (with how they ended up, `outcomes`) shown in an answer go as a note in the next question, so that one can say
 * "save it" or "make it monthly": if they were in the answer, it would learn to write the note instead of drawing. For the same reason, the text of the answer that proposed a
 * change ("check the data and press Save") is removed: a small model repeats it on the next change without proposing it.
 */
export function toHistory(messages: Stored[], outcomes = new Map<string, string>()): Turn[] {
  const turns = messages.map((m, i): Turn => {
    const shown = m.role === 'user' && i > 0 ? outputsOf(messages[i - 1]) : [];
    const notes = shown.flatMap(({ tool, output }) => {
      const c = chartOf(tool, output);
      const change = changeOf(tool, output);
      if (c) return [`(En pantalla hay un gráfico: ${JSON.stringify({ title: c.title, chart: c.chart, query: c.query, period: c.period })})`];
      return change ? (outcomes.get(change.proposalId) ?? []) : [];
    });
    const proposed = m.role === 'assistant' && outputsOf(m).some((o) => changeOf(o.tool, o.output));
    const text = proposed ? [] : partsOf(m).flatMap((p) => (p.type === 'text' ? [withoutNotice(p.text)] : []));
    return { role: m.role as Turn['role'], content: [...notes, ...text].join('\n').trim().slice(0, CHAT_MAX_LENGTH) };
  });
  const kept = turns.filter((t) => t.content);
  return kept.slice(kept.findIndex((t) => t.role === 'user'));
}

/** Conversations with the assistant: everyone sees their own and those others have shared in their workshop, and only edits their own. */
@Injectable()
export class ChatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
    private readonly changes: ChangesService,
  ) {}

  private get user() {
    return this.auth.requireUser();
  }

  private get visible(): Prisma.ChatWhereInput {
    const { organizationId, id } = this.user;
    return { organizationId, OR: [{ ownerUserId: id }, { shared: true }] };
  }

  private summary(c: Row): ChatSummaryDto {
    return { id: c.id, title: c.title, shared: c.shared, mine: c.ownerUserId === this.user.id, ownerName: c.owner.user.name, lastMessageAt: c.lastMessageAt.toISOString() };
  }

  async list(limit: number): Promise<ChatListDto> {
    const rows = await this.prisma.client.chat.findMany({ where: this.visible, include, orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }], take: limit + 1 });
    return { items: rows.slice(0, limit).map((c) => this.summary(c)), more: rows.length > limit };
  }

  async get(id: string): Promise<ChatDto> {
    const row = await this.prisma.client.chat.findFirst({ where: { ...this.visible, id }, include: { ...include, messages: { orderBy: { createdAt: 'asc' } } } });
    if (!row) throw new NotFoundException();
    const summary = this.summary(row);
    const messages = row.messages.filter((m) => canSee(m.needs, this.user.permissions, summary.mine));
    return {
      ...summary,
      messages: messages.map((m) => ({ id: m.id, role: m.role as Turn['role'], parts: partsOf(m) })),
      hidden: messages.length < row.messages.length,
    };
  }

  /** Stores the question (and creates the conversation if it is the first) and returns what has to be sent to the model. */
  async ask({ chatId, text }: ChatInput) {
    const { organizationId, id: ownerUserId, permissions } = this.user;
    const db = this.prisma.client;
    // With the id of someone else's conversation, the insert clashes with the primary key: 409.
    if (!(await db.chat.findFirst({ where: { organizationId, ownerUserId, id: chatId }, select: { id: true } }))) {
      await db.chat.create({ data: { id: chatId, organizationId, ownerUserId, title: titleOf(text) } });
    }
    const recent = await db.chatMessage.findMany({ where: { organizationId, chatId }, orderBy: { createdAt: 'desc' }, take: CHAT_MAX_MESSAGES - 1 });
    const known = recent.reverse().filter((m) => canSee(m.needs, permissions, true));
    // What it is reminded of may end up in the question or the answer: it inherits its permissions.
    const needs = [...new Set(known.flatMap((m) => m.needs))];
    const question = { role: 'user', parts: toJson([{ type: 'text', text }]) };
    await db.$transaction([
      db.chatMessage.create({ data: { organizationId, chatId, ...question, needs } }),
      db.chat.update({ where: { organizationId_id: { organizationId, id: chatId } }, data: { lastMessageAt: new Date() } }),
    ]);
    const outcomes = await this.changes.outcomes(known.flatMap((m) => outputsOf(m).flatMap((o) => changeOf(o.tool, o.output)?.proposalId ?? [])));
    return { messages: toHistory([...known, { role: 'user', parts: [{ type: 'text', text }] }], outcomes), needs };
  }

  /**
   * Stores the answer as it is shown. If it waited until the end, whoever saves a proposed change and reloads while the model
   * is still writing would lose the answer: when the browser leaves, the call to the model is cut.
   */
  // ponytail: if they leave or stop it before anything is shown, only the question remains.
  async answer(chatId: string, chunks: ReadableStream<UIMessageChunk>, needs: () => string[]) {
    const { organizationId, id: ownerUserId } = this.user;
    const id = randomUUID();
    const parts: ChatPartDto[] = [];
    const tools = new Map<string, string>();
    let text = '';
    const save = () =>
      this.prisma.client.$transaction(async (tx) => {
        // If it was deleted while answering, there is nothing left to store.
        const { count } = await tx.chat.updateMany({ where: { organizationId, ownerUserId, id: chatId }, data: { lastMessageAt: new Date() } });
        const content = { parts: toJson(parts), needs: needs() };
        if (count) await tx.chatMessage.upsert({ where: { id }, create: { id, organizationId, chatId, role: 'assistant', ...content }, update: content });
      });
    // If the database fails, the person should still get their answer: without `preventCancel` it would be cut.
    for await (const c of (chunks as NodeReadableStream<UIMessageChunk>).values({ preventCancel: true })) {
      if (c.type === 'text-start') text = '';
      else if (c.type === 'text-delta') text += c.delta;
      else if (c.type === 'text-end' && text.trim()) {
        parts.push({ type: 'text', text });
        await save();
      } else if (c.type === 'tool-input-available' || c.type === 'tool-input-error') {
        tools.set(c.toolCallId, c.toolName);
        if (c.type === 'tool-input-error') parts.push(toolPart(c.toolCallId, c.toolName, null, true));
      } else if (c.type === 'tool-output-available' || c.type === 'tool-output-error') {
        const part = toolPart(c.toolCallId, tools.get(c.toolCallId) ?? '', 'output' in c ? c.output : null, c.type === 'tool-output-error');
        parts.push(part);
        if ('output' in part && part.output) await save();
      } else if (c.type === 'finish' && parts.length) await save();
    }
  }

  async update(id: string, data: UpdateChatInput) {
    const { count } = await this.prisma.client.chat.updateMany({ where: this.own(id), data });
    if (!count) throw new NotFoundException();
    return { id };
  }

  async remove(id: string) {
    const { count } = await this.prisma.client.chat.deleteMany({ where: this.own(id) });
    if (!count) throw new NotFoundException();
  }

  private own(id: string) {
    const { organizationId, id: ownerUserId } = this.user;
    return { organizationId, ownerUserId, id };
  }
}

/** The first question, cut at a word boundary. */
export function titleOf(text: string) {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= 60 ? line : `${line.slice(0, 60).replace(/\s\S*$/, '')}…`;
}
