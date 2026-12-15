import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class OpenRouterProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'openrouter',
      displayName: 'OpenRouter',
      envKeyName: 'OPENROUTER_API_KEY',
      resolveEndpoint: () => 'https://openrouter.ai/api/v1/chat/completions',
      extraHeaders: () => ({
        'HTTP-Referer': (process.env.APP_URL || 'https://mystudent.app').trim(),
        'X-Title': 'MyStudent',
      }),
      includeStreamUsage: true,
      supportsJsonMode: true,
    });
  }
}
