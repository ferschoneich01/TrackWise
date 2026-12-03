export interface DebtIdentityInput {
  accountId: string;
  accountName: string;
}

export interface DebtAnonymizationResult<T extends DebtIdentityInput> {
  anonymizedDebts: Array<Omit<T, 'accountId' | 'accountName'> & { alias: string }>;
  aliasToOriginal: Map<string, { accountId: string; accountName: string }>;
}

const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const NICARAGUA_ID_REGEX = /\b\d{3}-\d{6}-\d{4}[A-Z]?\b/gi;
const LONG_DIGIT_SEQUENCE_REGEX = /\b(?:\d[\s-]?){4,}\b/g;
const SENSITIVE_ACCOUNT_NUMBER_REGEX = /\b(?:\d[\s-]?){6,}\b/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strips personally identifiable information (names, emails, account/card numbers,
 * Nicaraguan national IDs) and replaces internal account IDs with opaque aliases
 * before sending any payload to an external LLM.
 */
export class PiiSanitizer {
  public static scrubText(input: string, sensitiveTerms: ReadonlyArray<string> = []): string {
    let sanitized = input
      .replace(EMAIL_REGEX, '[EMAIL_OCULTO]')
      .replace(NICARAGUA_ID_REGEX, '[ID_OCULTO]')
      .replace(LONG_DIGIT_SEQUENCE_REGEX, '[NUMERO_OCULTO]');

    const tokens = new Set<string>();
    for (const term of sensitiveTerms) {
      const trimmed = term.trim();
      if (trimmed.length >= 3) {
        tokens.add(trimmed);
      }
      for (const word of trimmed.split(/\s+/)) {
        const cleanWord = word.replace(/[^A-Za-zÀ-ÿ0-9]/g, '');
        if (cleanWord.length >= 3) {
          tokens.add(cleanWord);
        }
      }
    }

    const sortedTokens = Array.from(tokens).sort((a, b) => b.length - a.length);
    for (const token of sortedTokens) {
      const pattern = new RegExp(escapeRegExp(token), 'gi');
      sanitized = sanitized.replace(pattern, '[DATO_OCULTO]');
    }

    return sanitized.trim();
  }

  /**
   * Sanitizes pasted bank notifications before AI fallback parsing:
   * redacts emails, Nicaraguan IDs, 6+ digit account/PAN sequences, and user names,
   * while preserving 4-digit years (e.g. 2026) and decimal amounts (e.g. 1,450.75).
   */
  public static scrubNotificationForAi(
    input: string,
    sensitiveTerms: ReadonlyArray<string> = [],
  ): string {
    let sanitized = input
      .replace(EMAIL_REGEX, '[EMAIL_OCULTO]')
      .replace(NICARAGUA_ID_REGEX, '[ID_OCULTO]')
      .replace(SENSITIVE_ACCOUNT_NUMBER_REGEX, '[CUENTA_OCULTA]');

    const tokens = new Set<string>();
    for (const term of sensitiveTerms) {
      const trimmed = term.trim();
      if (trimmed.length >= 3) {
        tokens.add(trimmed);
      }
      for (const word of trimmed.split(/\s+/)) {
        const cleanWord = word.replace(/[^A-Za-zÀ-ÿ0-9]/g, '');
        if (cleanWord.length >= 3) {
          tokens.add(cleanWord);
        }
      }
    }

    const sortedTokens = Array.from(tokens).sort((a, b) => b.length - a.length);
    for (const token of sortedTokens) {
      const pattern = new RegExp(escapeRegExp(token), 'gi');
      sanitized = sanitized.replace(pattern, '[DATO_OCULTO]');
    }

    return sanitized.trim();
  }

  public static anonymizeDebts<T extends DebtIdentityInput>(
    debts: ReadonlyArray<T>,
  ): DebtAnonymizationResult<T> {
    const aliasToOriginal = new Map<string, { accountId: string; accountName: string }>();
    const anonymizedDebts = debts.map((debt, idx) => {
      const alias = `DEBT_${idx + 1}`;
      aliasToOriginal.set(alias, {
        accountId: debt.accountId,
        accountName: debt.accountName,
      });

      const { accountId: _id, accountName: _name, ...rest } = debt;
      return {
        alias,
        ...rest,
      };
    });

    return {
      anonymizedDebts,
      aliasToOriginal,
    };
  }
}
