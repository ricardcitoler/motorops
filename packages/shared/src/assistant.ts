import * as z from 'zod';
import type { ChartType, MetricPeriod, MetricQuery, MetricResultDto } from './metrics.js';

// AI assistant and MCP server

/** `local`: a model served next to the application (Ollama, LM Studio, vLLM…); its address is set by the server, never by a workshop. */
export const AI_PROVIDERS = ['anthropic', 'openai', 'google', 'mistral', 'local'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

const modelId = z.string().trim().min(1).max(120).regex(/^[\w.:/@-]+$/, 'Invalid model');
/** Empty = the stored one is kept. */
const apiKey = z
  .string()
  .trim()
  .max(400)
  .regex(/^[\x21-\x7e]*$/, 'Invalid key')
  .optional()
  .transform((v) => v || undefined);

export const aiModelsSchema = z.object({ provider: z.enum(AI_PROVIDERS), apiKey });
export type AiModelsInput = z.infer<typeof aiModelsSchema>;
export const aiSettingsSchema = aiModelsSchema.extend({ model: modelId });
export type AiSettingsInput = z.infer<typeof aiSettingsSchema>;
export const mcpSettingsSchema = z.object({ enabled: z.boolean() });
export type McpSettingsInput = z.infer<typeof mcpSettingsSchema>;

/** The key never goes back to the web app: only whether there is one. */
export interface AiSettingsDto {
  provider: AiProvider | null;
  model: string | null;
  hasKey: boolean;
  mcpEnabled: boolean;
  /** Providers this server can use. */
  available: AiProvider[];
}

/** What the workshop has enabled. */
export interface AssistantStatusDto {
  chat: boolean;
  mcp: boolean;
}

export const MCP_KEY_DAYS = [30, 90, 365] as const;
export const createMcpKeySchema = z.object({
  name: z.string().trim().min(1).max(60),
  days: z.coerce.number().refine((d) => (MCP_KEY_DAYS as readonly number[]).includes(d), 'Invalid duration').default(90),
});
export type CreateMcpKeyInput = z.infer<typeof createMcpKeySchema>;
export interface McpKeyDto {
  id: string;
  name: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
}
/** The whole workshop's, for whoever manages the connections. */
export interface WorkshopMcpKeyDto extends McpKeyDto {
  userName: string;
}
/** The full key is only seen on creating it: its fingerprint stays in the database. */
export interface CreatedMcpKeyDto extends McpKeyDto {
  key: string;
}

/** Messages of the conversation the model is reminded of, and length of each. */
export const CHAT_MAX_MESSAGES = 30;
export const CHAT_MAX_LENGTH = 8000;
/** Only the question travels: the API has what came before. The browser sets the id, and the conversation is created with its first question. */
export const chatSchema = z.object({
  chatId: z.uuid(),
  text: z.string().trim().min(1).max(CHAT_MAX_LENGTH).refine((v) => !v.includes('\0'), 'Invalid text'),
});
export type ChatInput = z.infer<typeof chatSchema>;

export const updateChatSchema = z
  .object({ title: z.string().trim().min(1).max(100).refine((v) => !v.includes('\0'), 'Invalid text'), shared: z.boolean() })
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'Nothing to change');
export type UpdateChatInput = z.infer<typeof updateChatSchema>;
/** The most recent; `limit` grows when asking for more. */
export const chatListSchema = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(30) });
export type ChatListQuery = z.infer<typeof chatListSchema>;

export interface ChatSummaryDto {
  id: string;
  title: string;
  /** Seen by the others in the workshop who use the assistant (each one, only what they can see). */
  shared: boolean;
  mine: boolean;
  ownerName: string;
  lastMessageAt: string;
}
export interface ChatListDto {
  items: ChatSummaryDto[];
  /** There are more than those requested. */
  more: boolean;
}
/** In the shape of the AI SDK's messages, which is what the web app paints. Of the tools only the output shown remains. */
export type ChatPartDto =
  | { type: 'text'; text: string }
  | { type: `tool-${string}`; toolCallId: string; input: object; state: 'output-available'; output: unknown }
  | { type: `tool-${string}`; toolCallId: string; input: object; state: 'output-error'; errorText: string };
export interface ChatDto extends ChatSummaryDto {
  messages: { id: string; role: 'user' | 'assistant'; parts: ChatPartDto[] }[];
  /** Some part is missing that uses data the viewer cannot see. */
  hidden: boolean;
}

/** What `query_data` returns with a chart: the web app draws it in the conversation. */
export interface ShownChartDto {
  title: string | null;
  chart: ChartType;
  query: MetricQuery;
  period: MetricPeriod;
  result: MetricResultDto;
}

/** Records an AI may propose creating or editing. Nothing is saved until the person confirms it in the web app. */
export const CHANGE_TYPES = ['customer', 'vehicle', 'appointment', 'workOrder', 'workTask', 'product', 'supplier', 'machine'] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];
export type ChangeStatus = 'PENDING' | 'SAVED' | 'DISCARDED';
/** Days a proposal can be saved. */
export const CHANGE_DAYS = 7;
/** How a value is painted; those not among these are the name of their list in `enums` (priority, taskStatus…). */
export type ChangeKind = 'text' | 'money' | 'date' | 'datetime' | 'boolean' | (string & {});
export interface ChangeRow {
  field: string;
  kind: ChangeKind;
  /** null: empty (or, for a new record, there was nothing). For a relation, its name. */
  before: string | null;
  after: string | null;
}
export interface ChangeDto {
  id: string;
  type: ChangeType;
  action: 'create' | 'update';
  label: string | null;
  rows: ChangeRow[];
  status: ChangeStatus;
  /** The time to save it has run out. */
  expired: boolean;
  /** On saving it, the customer may receive a notification. */
  notifies: boolean;
  /** The record's page, when it exists. */
  path: string | null;
  /** Workshop's zone, to show the times. */
  timeZone: string;
  createdAt: string;
}
