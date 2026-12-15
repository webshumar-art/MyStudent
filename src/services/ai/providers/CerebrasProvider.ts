import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class CerebrasProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'cerebras',
      displayName: 'Cerebras',
      envKeyName: 'CEREBRAS_API_KEY',
      resolveEndpoint: () => 'https://api.cerebras.ai/v1/chat/completions',
      includeStreamUsage: false,
      supportsJsonMode: true,
    });
  }
}
