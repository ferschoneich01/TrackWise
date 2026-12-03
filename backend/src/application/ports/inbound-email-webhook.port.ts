import type { ParseTextResult } from '../use-cases/ingestion/ingestion.use-cases.js';

export interface InboundEmailMessage {
  messageId: string;
  fromAddress: string;
  toAddress: string;
  subject: string;
  textBody: string;
  receivedAt: Date;
}

export interface InboundEmailWebhookResult {
  status: 'PARSED_DRAFT' | 'USER_NOT_FOUND';
  messageId: string;
  userId?: string;
  parsedDraft?: ParseTextResult;
}

/**
 * Decoupled port for verifying & normalizing inbound forwarded email payloads
 * (e.g. Postmark, Resend, SendGrid, or Cloudflare Email Workers).
 */
export interface InboundEmailWebhookVerifierPort {
  readonly providerName: string;
  verifyAndNormalize(params: {
    rawBody: Buffer | string;
    headers: Record<string, string | string[] | undefined>;
    parsedBody: unknown;
  }): InboundEmailMessage;
}

export interface IInboundEmailIngestionHandler {
  handleInboundEmail(message: InboundEmailMessage): Promise<InboundEmailWebhookResult>;
}
