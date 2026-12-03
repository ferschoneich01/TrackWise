import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type {
  InboundEmailMessage,
  InboundEmailWebhookVerifierPort,
} from '../../application/ports/inbound-email-webhook.port.js';
import {
  ExternalServiceError,
  UnauthorizedError,
  ValidationError,
} from '../../domain/errors/domain.error.js';

const inboundEmailPayloadSchema = z.object({
  messageId: z.string().trim().min(1).max(200),
  from: z.string().trim().email('Valid sender email is required'),
  to: z.string().trim().email('Valid recipient email is required'),
  subject: z.string().trim().max(300).optional().default(''),
  text: z.string().trim().min(1, 'Email text content is required').max(20_000),
  receivedAt: z.string().datetime({ offset: true }).optional(),
});

/**
 * Verifies HMAC-SHA256 webhook signatures on `x-trackwise-webhook-signature`
 * and normalizes forwarded bank alert emails for the ingestion pipeline.
 */
export class HmacInboundEmailWebhookAdapter implements InboundEmailWebhookVerifierPort {
  public readonly providerName = 'hmac-sha256';

  constructor(private readonly webhookSecret: string) {}

  public verifyAndNormalize(params: {
    rawBody: Buffer | string;
    headers: Record<string, string | string[] | undefined>;
    parsedBody: unknown;
  }): InboundEmailMessage {
    if (!this.webhookSecret) {
      throw new ExternalServiceError(
        'INBOUND_EMAIL_WEBHOOK_SECRET is not configured on this server',
        503,
      );
    }

    const rawSigHeader = params.headers['x-trackwise-webhook-signature'];
    const signatureHeader = Array.isArray(rawSigHeader) ? rawSigHeader[0] : rawSigHeader;

    if (!signatureHeader || !signatureHeader.trim()) {
      throw new UnauthorizedError('Missing x-trackwise-webhook-signature header');
    }

    const providedHex = signatureHeader.trim().replace(/^sha256=/i, '');
    const expectedHex = createHmac('sha256', this.webhookSecret)
      .update(params.rawBody)
      .digest('hex');

    const providedBuf = Buffer.from(providedHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (
      providedBuf.length === 0 ||
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedError('Invalid inbound email webhook signature');
    }

    const parsed = inboundEmailPayloadSchema.safeParse(params.parsedBody);
    if (!parsed.success) {
      throw new ValidationError('Invalid inbound email webhook payload', parsed.error.flatten());
    }

    return {
      messageId: parsed.data.messageId,
      fromAddress: parsed.data.from.toLowerCase(),
      toAddress: parsed.data.to.toLowerCase(),
      subject: parsed.data.subject,
      textBody: parsed.data.text,
      receivedAt: parsed.data.receivedAt ? new Date(parsed.data.receivedAt) : new Date(),
    };
  }
}
