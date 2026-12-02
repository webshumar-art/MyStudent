import type {
  AIProviderAdapter,
  AIProviderGenerateInput,
  AIProviderResult,
} from '../types.ts';

function getApiKey(): string {
  const key = (process.env.OPENAI_API_KEY || '').trim();
  if (!key) {
    const err = new Error(
      'OpenAI no está configurado en el servidor (falta OPENAI_API_KEY).'
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  return key;
}

function buildMessages(input: AIProviderGenerateInput) {
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: input.systemInstruction },
  ];

  if (input.history && input.history.length > 0) {
    for (const item of input.history) {
      if (!item.content.trim()) continue;
      messages.push({ role: item.role, content: item.content });
    }
  }

  const contentParts: Array<Record<string, unknown>> = [];
  if (input.documents && input.documents.length > 0) {
    for (const doc of input.documents) {
      if (doc.dataBase64 && doc.mimeType.startsWith('image/')) {
        contentParts.push({
          type: 'image_url',
          image_url: {
            url: `data:${doc.mimeType};base64,${doc.dataBase64}`,
          },
        });
      } else if (doc.extractedText.trim()) {
        contentParts.push({
          type: 'text',
          text: `[Contenido de ${doc.fileName}]\n${doc.extractedText.slice(0, 40000)}`,
        });
      } else {
        contentParts.push({
          type: 'text',
          text: `[Documento adjunto: ${doc.fileName} (${doc.mimeType}) — usa Gemini si el archivo es PDF escaneado]`,
        });
      }
    }
  }

  contentParts.push({ type: 'text', text: input.prompt });
  messages.push({ role: 'user', content: contentParts });
  return messages;
}

export class OpenAIProvider implements AIProviderAdapter {
  readonly providerKey = 'openai' as const;

  isConfigured(): boolean {
    return Boolean((process.env.OPENAI_API_KEY || '').trim());
  }

  async generateText(input: AIProviderGenerateInput): Promise<AIProviderResult> {
    const apiKey = getApiKey();
    const payload: Record<string, unknown> = {
      model: input.modelKey,
      messages: buildMessages(input),
      max_tokens: input.maxOutputTokens || 4096,
    };

    if (input.jsonMode || input.responseSchema) {
      payload.response_format = { type: 'json_object' };
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: input.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; code?: string };
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    if (!res.ok) {
      const err = new Error(
        data.error?.message || `Error HTTP ${res.status} al consultar OpenAI.`
      ) as Error & { code?: string };
      err.code = res.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_ERROR';
      throw err;
    }

    return {
      text: String(data.choices?.[0]?.message?.content || ''),
      inputTokens: Number(data.usage?.prompt_tokens || 0),
      outputTokens: Number(data.usage?.completion_tokens || 0),
      finishReason: data.choices?.[0]?.finish_reason,
    };
  }

  async generateStream(
    input: AIProviderGenerateInput,
    onDelta: (delta: string) => void
  ): Promise<AIProviderResult> {
    const apiKey = getApiKey();
    const payload: Record<string, unknown> = {
      model: input.modelKey,
      messages: buildMessages(input),
      max_tokens: input.maxOutputTokens || 4096,
      stream: true,
      stream_options: { include_usage: true },
    };

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: input.signal,
    });

    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      const err = new Error(
        data.error?.message || `Error HTTP ${res.status} en stream de OpenAI.`
      ) as Error & { code?: string };
      err.code = 'PROVIDER_ERROR';
      throw err;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let finishReason: string | undefined;

    while (true) {
      const { value, done } = await reader.read();
      if (done || input.signal?.aborted) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const jsonPart = line.slice(5).trim();
        if (jsonPart === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonPart) as {
            choices?: Array<{ delta?: { content?: string }; finish_reason?: string }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullText += delta;
            onDelta(delta);
          }
          if (parsed.choices?.[0]?.finish_reason) {
            finishReason = parsed.choices[0].finish_reason;
          }
          if (parsed.usage) {
            inputTokens = Number(parsed.usage.prompt_tokens || inputTokens);
            outputTokens = Number(parsed.usage.completion_tokens || outputTokens);
          }
        } catch {
          // skip malformed SSE frame
        }
      }
    }

    return { text: fullText, inputTokens, outputTokens, finishReason };
  }
}
