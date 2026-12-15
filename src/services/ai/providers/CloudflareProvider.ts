import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

export class CloudflareProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerKey: 'cloudflare',
      displayName: 'Cloudflare Workers AI',
      envKeyName: 'CLOUDFLARE_API_TOKEN',
      isConfiguredFn: () =>
        Boolean(
          (process.env.CLOUDFLARE_API_TOKEN || '').trim() &&
            (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim()
        ),
      resolveApiKey: () => {
        const token = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
        const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
        if (!token || !accountId) {
          throw new Error(
            'Cloudflare Workers AI requiere CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID configurados en el servidor.'
          );
        }
        return token;
      },
      resolveEndpoint: () => {
        const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
        return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
      },
      includeStreamUsage: false,
      supportsJsonMode: false,
    });
  }
}
