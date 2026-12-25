import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createMistral } from '@ai-sdk/mistral';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { BadGatewayException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { AI_PROVIDERS, type AiProvider } from '@motorops/shared';
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from 'ai';

type Model = Exclude<LanguageModel, string>;
/** `key` is null only with the local model. */
export interface AiConnection {
  provider: AiProvider;
  key: string | null;
}

/**
 * Addresses are fixed, and the local model's is set by whoever deploys (AI_LOCAL_URL), never by a workshop: if a workshop
 * could write an address, it would make the server call its own internal network.
 */
const localUrl = () => process.env.AI_LOCAL_URL?.replace(/\/+$/, '') || null;
/** What workshops' keys are encrypted with. Without it none is stored and only the local model is offered. */
export const aiSecret = () => process.env.AI_SECRET_KEY || null;

const LIST: Record<AiProvider, (key: string) => { url: string; headers: Record<string, string> }> = {
  anthropic: (key) => ({ url: 'https://api.anthropic.com/v1/models?limit=100', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } }),
  openai: (key) => ({ url: 'https://api.openai.com/v1/models', headers: { authorization: `Bearer ${key}` } }),
  google: (key) => ({ url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', headers: { 'x-goog-api-key': key } }),
  mistral: (key) => ({ url: 'https://api.mistral.ai/v1/models', headers: { authorization: `Bearer ${key}` } }),
  local: () => ({ url: `${localUrl()}/models`, headers: {} }),
};

/** The AI providers. Tests replace it: it is the only place that reaches the network. */
@Injectable()
export class AiProviders {
  available(): AiProvider[] {
    return AI_PROVIDERS.filter((p) => (p === 'local' ? localUrl() : aiSecret()));
  }

  model({ provider, key }: AiConnection, model: string): Model {
    const apiKey = key ?? '';
    switch (provider) {
      case 'anthropic': return createAnthropic({ apiKey, baseURL: 'https://api.anthropic.com/v1' })(model);
      case 'openai': return createOpenAI({ apiKey, baseURL: 'https://api.openai.com/v1' })(model);
      case 'google': return createGoogleGenerativeAI({ apiKey, baseURL: 'https://generativelanguage.googleapis.com/v1beta' })(model);
      case 'mistral': return createMistral({ apiKey, baseURL: 'https://api.mistral.ai/v1' })(model);
      // Without a temperature, Ollama uses 1 and small models make up field names; 0.6 is the one recommended for Qwen3. It stops at the start of an embedded image: it used to write the whole base64 for a minute.
      case 'local':
        return wrapLanguageModel({
          model: createOpenAICompatible({ name: 'local', baseURL: localUrl() ?? '', includeUsage: true })(model),
          middleware: defaultSettingsMiddleware({ settings: { temperature: 0.6, topP: 0.95, stopSequences: ['](data:'] } }),
        });
    }
  }

  /** Models the key gives access to: used to choose one and to check that the key works. */
  async models({ provider, key }: AiConnection): Promise<string[]> {
    const { url, headers } = LIST[provider](key ?? '');
    const res = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    // Google answers 400 to a key that does not exist.
    if (res && [400, 401, 403].includes(res.status)) throw new UnprocessableEntityException('The provider does not accept that key');
    if (!res?.ok) throw new BadGatewayException('The AI provider is not answering: try again in a moment');
    const body = (await res.json().catch(() => ({}))) as { data?: { id?: unknown }[]; models?: { name?: unknown; supportedGenerationMethods?: string[] }[] };
    const ids =
      provider === 'google'
        ? (body.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => String(m.name).replace(/^models\//, ''))
        : (body.data ?? []).map((m) => String(m.id));
    return [...new Set(ids)].sort();
  }
}
