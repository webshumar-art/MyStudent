import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class GroqProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'groq',
      displayName: 'Groq',
      envKeyName: 'GROQ_API_KEY',
      resolveEndpoint: () => 'https://api.groq.com/openai/v1/chat/completions',
      includeStreamUsage: true,
      supportsJsonMode: true,
    });
  }
}
