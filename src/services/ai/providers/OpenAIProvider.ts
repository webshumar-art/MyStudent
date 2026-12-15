import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class OpenAIProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'openai',
      displayName: 'OpenAI',
      envKeyName: 'OPENAI_API_KEY',
      resolveEndpoint: () => 'https://api.openai.com/v1/chat/completions',
      includeStreamUsage: true,
      supportsJsonMode: true,
    });
  }
}
