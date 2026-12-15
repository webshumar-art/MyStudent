import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class MistralProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'mistral',
      displayName: 'Mistral AI',
      envKeyName: 'MISTRAL_API_KEY',
      resolveEndpoint: () => 'https://api.mistral.ai/v1/chat/completions',
      includeStreamUsage: false,
      supportsJsonMode: true,
    });
  }
}
