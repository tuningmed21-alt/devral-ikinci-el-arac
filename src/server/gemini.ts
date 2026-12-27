import 'server-only';
import { GoogleGenAI } from '@google/genai';

/**
 * Hibrit Ekonomik Yapay Zekâ Motoru:
 * 1) Öncelik (Varsayılan): Google Gemini 3.5 Flash-Lite (`@google/genai` Interactions API + anahtar rotasyonu)
 * 2) Otomatik Yedek: DeepSeek Flash (`deepseek-flash` — OpenAI uyumlu API, hem metin hem görsel/vision destekli)
 *
 * `AI_PROVIDER=gemini` (varsayılan) ile önce Google Gemini çalışır; geçici hata durumunda
 * tanımlıysa DeepSeek yedek olarak devreye girer (`AI_PROVIDER=deepseek` seçilirse tersi uygulanır).
 */

export function deepseekKey(): string {
  return (process.env.DEEPSEEK_API_KEY ?? '').trim();
}

export function deepseekModel(): string {
  return (process.env.DEEPSEEK_MODEL || 'deepseek-flash').trim();
}

export function deepseekBaseUrl(): string {
  return (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').trim().replace(/\/$/, '');
}

export function deepseekConfigured(): boolean {
  return Boolean(deepseekKey());
}

export function geminiKeys(): string[] {
  const raw = [process.env.GEMINI_API_KEY ?? '', process.env.GEMINI_API_KEYS ?? '']
    .join(',')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  return [...new Set(raw)];
}

export function geminiModels(): string[] {
  const preferred = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  return [...new Set([preferred, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].filter(Boolean))];
}

export function geminiConfigured(): boolean {
  return geminiKeys().length > 0;
}

export function aiConfigured(): boolean {
  return deepseekConfigured() || geminiConfigured();
}

type CreateParams = Omit<Parameters<GoogleGenAI['interactions']['create']>[0], 'model' | 'stream'> & {
  stream?: false;
};

/**
 * Google GenAI Interactions API çağrısını yedek anahtar ve Flash-Lite model rotasyonuyla çalıştırır.
 * store: false varsayılandır; kullanıcı mesajları ve fotoğrafları dış sunucuda saklanmaz.
 */
export async function runGeminiInteraction(params: CreateParams, opts?: { forceKey?: string; forceModel?: string }) {
  const keys = opts?.forceKey ? [opts.forceKey] : geminiKeys();
  if (!keys.length) throw new Error('GEMINI_API_KEY tanımlı değil.');
  const models = opts?.forceModel ? [opts.forceModel] : geminiModels();

  let lastError: unknown = null;
  for (const model of models) {
    for (const apiKey of keys) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { timeout: 25_000 },
        });
        const interaction = await ai.interactions.create({
          store: false,
          ...params,
          model,
          stream: false,
        });
        return { interaction, apiKey, model };
      } catch (err) {
        lastError = err;
        const status = (err as { status?: number })?.status;
        const msg = String((err as Error)?.message ?? err);
        const retryable = status === 429 || status === 503 || status === 500 || /429|quota|rate|timeout|503/i.test(msg);
        if (!retryable) break;
      }
    }
  }
  throw lastError ?? new Error('Yapay zekâ servisine şu an ulaşılamıyor.');
}

export type UnifiedToolDef = {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type UnifiedToolCall = {
  name: string;
  arguments: Record<string, unknown>;
};

export type UnifiedAiResult = {
  text: string;
  toolCalls: UnifiedToolCall[];
  model: string;
  provider: 'deepseek' | 'gemini';
};

export type UnifiedAiInput = {
  system: string;
  prompt: string;
  image?: { base64: string; mime: string };
  tools?: UnifiedToolDef[];
  jsonSchema?: Record<string, unknown>;
  maxTokens?: number;
};

async function callDeepSeek(input: UnifiedAiInput): Promise<UnifiedAiResult> {
  const key = deepseekKey();
  if (!key) throw new Error('DEEPSEEK_API_KEY tanımlı değil.');
  const model = deepseekModel();

  const userContent = input.image
    ? [
        { type: 'image_url', image_url: { url: `data:${input.image.mime};base64,${input.image.base64}` } },
        { type: 'text', text: input.prompt },
      ]
    : input.prompt;

  const body: Record<string, unknown> = {
    model,
    temperature: input.jsonSchema ? 0.1 : 0.3,
    max_tokens: input.maxTokens ?? 480,
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: userContent },
    ],
  };

  if (input.jsonSchema) {
    body.response_format = { type: 'json_object' };
  }
  if (input.tools?.length) {
    body.tools = input.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));
    body.tool_choice = 'auto';
  }

  const res = await fetch(`${deepseekBaseUrl()}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });

  if (!res.ok) {
    throw new Error(`DeepSeek HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: {
      message?: {
        content?: string | null;
        tool_calls?: { function?: { name?: string; arguments?: string } }[];
      };
    }[];
  };
  const msg = data.choices?.[0]?.message;
  const toolCalls: UnifiedToolCall[] = [];
  for (const tc of msg?.tool_calls ?? []) {
    const name = tc.function?.name;
    if (!name) continue;
    let args: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(tc.function?.arguments || '{}');
      if (parsed && typeof parsed === 'object') args = parsed as Record<string, unknown>;
    } catch { /* boş argüman */ }
    toolCalls.push({ name, arguments: args });
  }

  return {
    text: (msg?.content ?? '').trim(),
    toolCalls,
    model,
    provider: 'deepseek',
  };
}

async function callGemini(input: UnifiedAiInput): Promise<UnifiedAiResult> {
  if (!geminiConfigured()) {
    throw new Error('GEMINI_API_KEY tanımlı değil.');
  }

  const geminiInput = input.image
    ? [
        { type: 'image' as const, data: input.image.base64, mime_type: input.image.mime },
        { type: 'text' as const, text: input.prompt },
      ]
    : input.prompt;

  const { interaction, model } = await runGeminiInteraction({
    system_instruction: input.system,
    input: geminiInput,
    ...(input.tools?.length ? { tools: input.tools } : {}),
    ...(input.jsonSchema
      ? {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: input.jsonSchema,
          },
        }
      : {}),
  });

  const toolCalls: UnifiedToolCall[] = (interaction.steps ?? [])
    .filter((s) => s.type === 'function_call')
    .map((s) => ({
      name: s.name,
      arguments: ((s.arguments ?? {}) as Record<string, unknown>),
    }));

  return {
    text: (interaction.output_text ?? '').trim(),
    toolCalls,
    model,
    provider: 'gemini',
  };
}

/**
 * Birleşik ekonomik yapay zekâ çağrısı:
 * Varsayılan olarak önce Google Gemini (1. sıra) çalışır; hata olursa tanımlıysa DeepSeek'e düşer.
 * AI_PROVIDER=deepseek verilirse önce DeepSeek denenir, hata olursa Gemini devralır.
 */
export async function runEconomicAi(input: UnifiedAiInput): Promise<UnifiedAiResult> {
  const preferDeepSeek = (process.env.AI_PROVIDER ?? 'gemini').trim().toLowerCase() === 'deepseek';

  if (preferDeepSeek) {
    if (deepseekConfigured()) {
      try {
        return await callDeepSeek(input);
      } catch (err) {
        if (!geminiConfigured()) throw err;
      }
    }
    return callGemini(input);
  }

  if (geminiConfigured()) {
    try {
      return await callGemini(input);
    } catch (err) {
      if (!deepseekConfigured()) throw err;
    }
  }

  if (deepseekConfigured()) {
    return callDeepSeek(input);
  }

  throw new Error('Yapay zekâ sağlayıcısı tanımlı değil.');
}
