import { Decimal } from 'decimal.js';
import type { AccountEntity, CategoryEntity } from '../../../domain/entities/index.js';
import type { Currency, IngestionSource, TransactionType } from '../../../domain/enums/domain.enums.js';
import { ForbiddenError, NotFoundError } from '../../../domain/errors/domain.error.js';
import type { IAccountRepository } from '../../../domain/repositories/account.repository.js';
import type { ICategoryRepository } from '../../../domain/repositories/category.repository.js';
import type { ITransactionRepository } from '../../../domain/repositories/transaction.repository.js';
import type { IUserRepository } from '../../../domain/repositories/user.repository.js';
import {
  type BankInstitution,
  BankNotificationParserService,
} from '../../../domain/services/bank-notification-parser.service.js';
import { CategoryMatcherService } from '../../../domain/services/category-matcher.service.js';
import { PiiSanitizer } from '../../../domain/services/pii-sanitizer.service.js';
import {
  type StatementInputFormat,
  StatementParserService,
  type StatementPreviewResult,
} from '../../../domain/services/statement-parser.service.js';
import type { AIProvider } from '../../ports/ai-advisor.port.js';
import type {
  IInboundEmailIngestionHandler,
  InboundEmailMessage,
  InboundEmailWebhookResult,
} from '../../ports/inbound-email-webhook.port.js';

export interface ParseTextCommand {
  text: string;
  referenceDate?: Date;
}

export interface TransactionDraft {
  amount: string | null;
  currency: Currency;
  merchant: string | null;
  suggestedCategory: string | null;
  suggestedCategoryId: string | null;
  date: string;
  cardLast4: string | null;
  type: TransactionType;
  description: string | null;
  matchedAccountId: string | null;
  matchedAccountName: string | null;
  ingestionSource: IngestionSource;
}

export interface ParseTextResult {
  draft: TransactionDraft;
  meta: {
    parserUsed: 'REGEX' | 'AI_FALLBACK';
    confidence: 'HIGH' | 'MEDIUM' | 'LOW';
    detectedInstitution: BankInstitution | null;
    aiProviderUsed?: string;
  };
}

export interface ImportStatementCommand {
  content: string;
  format?: StatementInputFormat;
  accountId?: string | null;
  defaultCurrency?: Currency;
}

function matchAccount(
  accounts: ReadonlyArray<AccountEntity>,
  cardLast4: string | null,
  institution: BankInstitution | null,
  currency: Currency,
): AccountEntity | null {
  if (cardLast4) {
    const byLast4 = accounts.find((acc) => acc.name.includes(cardLast4));
    if (byLast4) return byLast4;
  }

  if (institution) {
    const instLower = institution.toLowerCase();
    const byInstAndCurrency = accounts.find(
      (acc) =>
        acc.currency === currency &&
        (acc.institution?.toLowerCase().includes(instLower) ||
          acc.name.toLowerCase().includes(instLower)),
    );
    if (byInstAndCurrency) return byInstAndCurrency;
  }

  return null;
}

function resolveCategoryByAiOrKeywords(
  aiCategoryName: string | null,
  merchant: string | null,
  categories: ReadonlyArray<CategoryEntity>,
  txType: TransactionType,
): { suggestedCategory: string | null; suggestedCategoryId: string | null } {
  if (aiCategoryName) {
    const lower = aiCategoryName.trim().toLowerCase();
    const matched = categories.find((cat) => cat.name.trim().toLowerCase() === lower);
    if (matched) {
      return {
        suggestedCategory: matched.name,
        suggestedCategoryId: matched.id,
      };
    }
  }

  const byMerchant = CategoryMatcherService.suggestCategory(merchant, categories, txType);
  if (byMerchant.suggestedCategory) {
    return byMerchant;
  }

  return {
    suggestedCategory: aiCategoryName,
    suggestedCategoryId: null,
  };
}

export class IngestionUseCases implements IInboundEmailIngestionHandler {
  constructor(
    private readonly aiProvider: AIProvider,
    private readonly userRepository: IUserRepository,
    private readonly accountRepository: IAccountRepository,
    private readonly categoryRepository: ICategoryRepository,
    private readonly transactionRepository: ITransactionRepository,
  ) {}

  public async parseNotificationText(
    userId: string,
    command: ParseTextCommand,
  ): Promise<ParseTextResult> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const [accounts, categories] = await Promise.all([
      this.accountRepository.findAllByUser(userId, { includeArchived: false }),
      this.categoryRepository.findAllForUser(userId),
    ]);

    const refDate = command.referenceDate ?? new Date();
    const regexResult = BankNotificationParserService.parse(command.text, {
      referenceDate: refDate,
    });

    if (regexResult.isComplete && regexResult.amount && regexResult.currency) {
      const categoryMatch = CategoryMatcherService.suggestCategory(
        regexResult.merchant ?? command.text,
        categories,
        regexResult.type,
      );
      const matchedAcc = matchAccount(
        accounts,
        regexResult.cardLast4,
        regexResult.detectedInstitution,
        regexResult.currency,
      );

      return {
        draft: {
          amount: regexResult.amount,
          currency: regexResult.currency,
          merchant: regexResult.merchant,
          suggestedCategory: categoryMatch.suggestedCategory,
          suggestedCategoryId: categoryMatch.suggestedCategoryId,
          date: regexResult.date.toISOString().slice(0, 10),
          cardLast4: regexResult.cardLast4,
          type: regexResult.type,
          description: regexResult.merchant,
          matchedAccountId: matchedAcc?.id ?? null,
          matchedAccountName: matchedAcc?.name ?? null,
          ingestionSource: 'TEXT_PASTE',
        },
        meta: {
          parserUsed: 'REGEX',
          confidence: regexResult.dateExtracted ? 'HIGH' : 'MEDIUM',
          detectedInstitution: regexResult.detectedInstitution,
        },
      };
    }

    // AI Fallback with strict PII scrubbing
    const emailLocal = user.email.split('@')[0] ?? '';
    const sensitiveTerms = [user.fullName, user.email, emailLocal];
    const sanitizedText = PiiSanitizer.scrubNotificationForAi(command.text, sensitiveTerms);

    const aiParsed = await this.aiProvider.parseBankNotificationText({
      sanitizedText,
      availableCategoryNames: categories.map((c) => c.name),
      preferredCurrency: user.preferredCurrency,
      referenceDateIso: refDate.toISOString().slice(0, 10),
    });

    const finalAmount = regexResult.amount ?? (aiParsed.amount ? new Decimal(aiParsed.amount).toFixed(2) : null);
    const finalCurrency = regexResult.currency ?? aiParsed.currency ?? user.preferredCurrency;
    const finalMerchant = aiParsed.merchant ?? regexResult.merchant;
    const finalType = regexResult.type !== 'EXPENSE' ? regexResult.type : aiParsed.type;
    const finalDateIso = regexResult.dateExtracted
      ? regexResult.date.toISOString().slice(0, 10)
      : (aiParsed.dateIso ?? refDate.toISOString().slice(0, 10));

    const categoryMatch = resolveCategoryByAiOrKeywords(
      aiParsed.suggestedCategoryName,
      finalMerchant,
      categories,
      finalType,
    );
    const matchedAcc = matchAccount(
      accounts,
      regexResult.cardLast4,
      regexResult.detectedInstitution,
      finalCurrency,
    );

    return {
      draft: {
        amount: finalAmount,
        currency: finalCurrency,
        merchant: finalMerchant,
        suggestedCategory: categoryMatch.suggestedCategory,
        suggestedCategoryId: categoryMatch.suggestedCategoryId,
        date: finalDateIso,
        cardLast4: regexResult.cardLast4,
        type: finalType,
        description: finalMerchant,
        matchedAccountId: matchedAcc?.id ?? null,
        matchedAccountName: matchedAcc?.name ?? null,
        ingestionSource: 'TEXT_PASTE',
      },
      meta: {
        parserUsed: 'AI_FALLBACK',
        confidence: finalAmount && finalMerchant ? 'MEDIUM' : 'LOW',
        detectedInstitution: regexResult.detectedInstitution,
        aiProviderUsed: this.aiProvider.providerName,
      },
    };
  }

  public async previewStatementImport(
    userId: string,
    command: ImportStatementCommand,
  ): Promise<StatementPreviewResult & { accountId: string | null }> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    let defaultCurrency = command.defaultCurrency ?? user.preferredCurrency;
    let verifiedAccountId: string | null = null;

    if (command.accountId) {
      const account = await this.accountRepository.findById(command.accountId);
      if (!account) {
        throw new NotFoundError('Account not found');
      }
      if (account.userId !== userId) {
        throw new ForbiddenError('You cannot import statements into another user account');
      }
      verifiedAccountId = account.id;
      if (!command.defaultCurrency) {
        defaultCurrency = account.currency;
      }
    }

    const categories = await this.categoryRepository.findAllForUser(userId);

    // First pass parse to know date bounds for targeted DB duplicate lookup
    const preliminary = StatementParserService.parseAndDetectDuplicates({
      content: command.content,
      format: command.format,
      defaultCurrency,
      existingTransactions: [],
      categories,
    });

    if (preliminary.items.length === 0) {
      return {
        ...preliminary,
        accountId: verifiedAccountId,
      };
    }

    const timestamps = preliminary.items.map((item) =>
      new Date(`${item.date}T12:00:00.000Z`).getTime(),
    );
    const minDate = new Date(Math.min(...timestamps) - 86_400_000);
    const maxDate = new Date(Math.max(...timestamps) + 86_400_000);

    const existingTransactions = await this.transactionRepository.findAllByUserInDateRange(
      userId,
      minDate,
      maxDate,
    );

    const finalPreview = StatementParserService.parseAndDetectDuplicates({
      content: command.content,
      format: command.format,
      defaultCurrency,
      existingTransactions,
      categories,
    });

    return {
      ...finalPreview,
      accountId: verifiedAccountId,
    };
  }

  public async handleInboundEmail(message: InboundEmailMessage): Promise<InboundEmailWebhookResult> {
    const user = await this.userRepository.findByEmail(message.fromAddress);
    if (!user || !user.isActive) {
      return {
        status: 'USER_NOT_FOUND',
        messageId: message.messageId,
      };
    }

    const combinedText = message.subject
      ? `${message.subject}\n${message.textBody}`
      : message.textBody;

    const parsedDraft = await this.parseNotificationText(user.id, {
      text: combinedText,
      referenceDate: message.receivedAt,
    });

    return {
      status: 'PARSED_DRAFT',
      messageId: message.messageId,
      userId: user.id,
      parsedDraft,
    };
  }
}
