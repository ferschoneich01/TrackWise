import type { ZodType } from 'zod';
import {
  type AIDebtStrategyAdviceOutput,
  type AIParsedNotificationOutput,
  type AIPurchaseAdviceOutput,
  type AIProvider,
  type AnonymizedDebtPlanPromptInput,
  type AnonymizedNotificationParsePromptInput,
  type AnonymizedPurchaseAdvicePromptInput,
  aiDebtStrategyAdviceSchema,
  aiParsedNotificationSchema,
  aiPurchaseAdviceSchema,
} from '../../application/ports/ai-advisor.port.js';
import { ExternalServiceError } from '../../domain/errors/domain.error.js';

export interface GeminiAIProviderConfig {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const PURCHASE_ADVICE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: [
    'verdict',
    'headline',
    'empatheticAnalysis',
    'recommendedOption',
    'pros',
    'risks',
    'actionItems',
  ],
  properties: {
    verdict: {
      type: 'STRING',
      enum: ['BUY_NOW_CASH', 'USE_INSTALLMENTS', 'WAIT_NEXT_PAYCHECK', 'AVOID_FOR_NOW'],
    },
    headline: { type: 'STRING' },
    empatheticAnalysis: { type: 'STRING' },
    recommendedOption: { type: 'STRING' },
    pros: { type: 'ARRAY', items: { type: 'STRING' } },
    risks: { type: 'ARRAY', items: { type: 'STRING' } },
    actionItems: { type: 'ARRAY', items: { type: 'STRING' } },
  },
} as const;

const DEBT_PLAN_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: [
    'recommendedStrategy',
    'headline',
    'empatheticGuidance',
    'paycheckActionPlan',
    'prioritySteps',
  ],
  properties: {
    recommendedStrategy: {
      type: 'STRING',
      enum: ['AVALANCHE', 'SNOWBALL'],
    },
    headline: { type: 'STRING' },
    empatheticGuidance: { type: 'STRING' },
    paycheckActionPlan: { type: 'ARRAY', items: { type: 'STRING' } },
    prioritySteps: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['debtAlias', 'rationale'],
        properties: {
          debtAlias: { type: 'STRING' },
          rationale: { type: 'STRING' },
        },
      },
    },
  },
} as const;

const NOTIFICATION_PARSE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['amount', 'currency', 'merchant', 'type', 'dateIso', 'suggestedCategoryName'],
  properties: {
    amount: { type: 'STRING', nullable: true },
    currency: { type: 'STRING', enum: ['NIO', 'USD'], nullable: true },
    merchant: { type: 'STRING', nullable: true },
    type: { type: 'STRING', enum: ['INCOME', 'EXPENSE', 'CREDIT_CARD_PAYMENT'] },
    dateIso: { type: 'STRING', nullable: true },
    suggestedCategoryName: { type: 'STRING', nullable: true },
  },
} as const;

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

/**
 * Gemini API implementation of AIProvider enforcing strict JSON Structured Outputs.
 * Sends API key via x-goog-api-key header and expects exclusively anonymized payloads.
 */
export class GeminiAIProvider implements AIProvider {
  public readonly providerName = 'gemini';
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly config: GeminiAIProviderConfig) {
    this.timeoutMs = config.timeoutMs ?? 20_000;
    this.fetchFn = config.fetchFn ?? globalThis.fetch;
  }

  public async generatePurchaseAdvice(
    input: AnonymizedPurchaseAdvicePromptInput,
  ): Promise<AIPurchaseAdviceOutput> {
    const systemInstruction =
      'Eres un asesor financiero personal empático y práctico especializado en finanzas personales en Nicaragua (Córdobas NIO y Dólares USD, pagos quincenales). Analiza los datos numéricos anonimizados de la simulación de compra y responde EXCLUSIVAMENTE en español con un JSON válido que siga exactamente el esquema proporcionado. No inventes cifras.';

    const userPrompt = `Evalúa este escenario de compra anonimizado y recomienda si conviene pagar de contado, diferir a cuotas, esperar a la próxima quincena o evitar la compra por ahora:\n${JSON.stringify(input)}`;

    return this.callGeminiStructured(
      systemInstruction,
      userPrompt,
      PURCHASE_ADVICE_RESPONSE_SCHEMA,
      aiPurchaseAdviceSchema,
    );
  }

  public async generateDebtStrategyNarrative(
    input: AnonymizedDebtPlanPromptInput,
  ): Promise<AIDebtStrategyAdviceOutput> {
    const systemInstruction =
      'Eres un asesor financiero personal empático y claro especializado en salida de deudas en Nicaragua (pagos por quincena, método Avalancha vs Bola de Nieve). Usa los alias de deuda exactamente como vienen (ej. DEBT_1, DEBT_2) sin inventar nombres reales. Responde EXCLUSIVAMENTE en español con un JSON válido según el esquema.';

    const userPrompt = `Compara los escenarios matemáticos Avalancha vs Bola de Nieve y genera recomendaciones concretas sobre cuánto abonar en cada quincena:\n${JSON.stringify(input)}`;

    return this.callGeminiStructured(
      systemInstruction,
      userPrompt,
      DEBT_PLAN_RESPONSE_SCHEMA,
      aiDebtStrategyAdviceSchema,
    );
  }

  public async parseBankNotificationText(
    input: AnonymizedNotificationParsePromptInput,
  ): Promise<AIParsedNotificationOutput> {
    const systemInstruction =
      'Eres un extractor estructurado de movimientos bancarios de Nicaragua (NIO/USD). Analiza el texto ya anonimizado y extrae monto decimal con 2 decimales (ej. "12.99"), moneda ("NIO" o "USD"), comercio, tipo ("INCOME", "EXPENSE" o "CREDIT_CARD_PAYMENT"), fecha ISO YYYY-MM-DD (resolviendo "ayer" o "hoy" respecto a referenceDateIso) y una categoría sugerida de availableCategoryNames. Si un dato no existe, usa null. Responde EXCLUSIVAMENTE en JSON válido según el esquema.';

    const userPrompt = `Extrae los campos de la transacción desde este texto:\n${JSON.stringify(input)}`;

    return this.callGeminiStructured(
      systemInstruction,
      userPrompt,
      NOTIFICATION_PARSE_RESPONSE_SCHEMA,
      aiParsedNotificationSchema,
    );
  }

  private async callGeminiStructured<T>(
    systemInstruction: string,
    userPrompt: string,
    responseSchema: Record<string, unknown>,
    zodSchema: ZodType<T>,
  ): Promise<T> {
    if (!this.config.apiKey) {
      throw new ExternalServiceError(
        'GEMINI_API_KEY is not configured for the AI Financial Advisor',
        503,
      );
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.config.model)}:generateContent`;

    let response: Response;
    try {
      response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.config.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Network error calling Gemini API';
      throw new ExternalServiceError(`Gemini API request failed: ${message}`, 502);
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new ExternalServiceError(
        `Gemini API returned HTTP ${response.status}`,
        502,
        errorText.slice(0, 300),
      );
    }

    const body = (await response.json()) as GeminiGenerateContentResponse;
    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new ExternalServiceError('Gemini API returned an empty candidate response', 502);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new ExternalServiceError('Gemini API returned invalid JSON output', 502);
    }

    const validated = zodSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new ExternalServiceError(
        'Gemini API JSON output failed strict schema validation',
        502,
        validated.error.flatten(),
      );
    }

    return validated.data;
  }
}

/**
 * Deterministic Spanish fallback advisor used in local development when GEMINI_API_KEY is unset.
 */
export class RuleBasedFallbackAIProvider implements AIProvider {
  public readonly providerName = 'rule-based-fallback';

  public async generatePurchaseAdvice(
    input: AnonymizedPurchaseAdvicePromptInput,
  ): Promise<AIPurchaseAdviceOutput> {
    if (input.exceedsCreditLimit || input.hasLiquidityDeficit || input.riskLevel === 'HIGH') {
      return {
        verdict: 'AVOID_FOR_NOW',
        headline: 'Conviene posponer esta compra para proteger tu liquidez',
        empatheticAnalysis: `Esta compra compromete el ${input.committedIncomePercentage}% de tu ingreso mensual y podría generar presión o déficit en tu flujo de los próximos 6 meses.`,
        recommendedOption:
          'Espera a acumular un mayor colchón o evalúa una alternativa de menor monto.',
        pros: ['Evitas sobregirar tu flujo o caer en déficit de efectivo'],
        risks: [
          `Riesgo ${input.riskLevel}: el saldo más bajo proyectado en 6 meses llega a ${input.lowestProjectedBalance6Months} ${input.currency}.`,
        ],
        actionItems: [
          'Reserva un porcentaje fijo en tus próximas 2 quincenas antes de decidir.',
          'Revisa categorías con margen disponible para reasignar presupuesto.',
        ],
      };
    }

    if (input.riskLevel === 'MEDIUM') {
      const waitDaysMsg =
        input.daysUntilNextPaycheck !== null && input.daysUntilNextPaycheck <= 10
          ? `Faltan ${input.daysUntilNextPaycheck} días para tu próximo pago; esperar te dará mayor tranquilidad.`
          : 'Diferir en cuotas Tasa 0 reduce el golpe inmediato sobre tu efectivo.';

      return {
        verdict:
          input.paymentMethod === 'CREDIT_INSTALLMENTS'
            ? 'USE_INSTALLMENTS'
            : 'WAIT_NEXT_PAYCHECK',
        headline: 'Compra viable con precaución moderada',
        empatheticAnalysis: `Tu saldo inicial (${input.initialLiquidBalance} ${input.currency}) cubre la operación, pero el gasto compromete el ${input.committedIncomePercentage}% de tu ingreso mensual.`,
        recommendedOption: waitDaysMsg,
        pros: ['No compromete tu saldo neto en rojo a 6 meses'],
        risks: [`Compromiso mensual del ${input.committedIncomePercentage}% sobre ingresos`],
        actionItems: [
          'Evita asumir nuevos gastos discrecionales durante este ciclo.',
          'Asegura el pago puntual de la cuota antes de tu fecha límite.',
        ],
      };
    }

    return {
      verdict:
        input.paymentMethod === 'CREDIT_INSTALLMENTS' ? 'USE_INSTALLMENTS' : 'BUY_NOW_CASH',
      headline: 'Compra saludable dentro de tu presupuesto',
      empatheticAnalysis: `Tu flujo proyectado se mantiene sólido (${input.month0EndingBalance} ${input.currency} al cierre del primer mes) con solo el ${input.committedIncomePercentage}% de ingreso comprometido.`,
      recommendedOption:
        input.paymentMethod === 'CREDIT_INSTALLMENTS'
          ? `Puedes utilizar las ${input.installmentsCount} cuotas proyectadas (${input.monthlyInstallment} ${input.currency}/mes).`
          : `Puedes pagarlo de contado (${input.purchaseAmount} ${input.currency}) sin afectar tus metas.`,
      pros: ['Flujo positivo sostenido durante los próximos 6 meses'],
      risks: ['Recuerda respetar tus presupuestos mensuales de gastos cotidianos'],
      actionItems: ['Registra la transacción apenas realices la compra para mantener tu balance al día.'],
    };
  }

  public async generateDebtStrategyNarrative(
    input: AnonymizedDebtPlanPromptInput,
  ): Promise<AIDebtStrategyAdviceOutput> {
    if (input.debts.length === 0) {
      return {
        recommendedStrategy: 'AVALANCHE',
        headline: 'No registras saldos pendientes en tarjetas de crédito',
        empatheticGuidance:
          'Excelente posición financiera: al no tener deudas activas, puedes canalizar tu excedente mensual hacia ahorro o inversión.',
        paycheckActionPlan: ['Destina tu excedente quincenal a tu fondo de emergencia.'],
        prioritySteps: [],
      };
    }

    const useSnowball =
      input.snowballSummary.firstDebtClearedMonth !== null &&
      input.avalancheSummary.firstDebtClearedMonth !== null &&
      input.snowballSummary.firstDebtClearedMonth < input.avalancheSummary.firstDebtClearedMonth &&
      Number(input.interestSavedByAvalanche) <= 0;

    const recommendedStrategy = useSnowball ? 'SNOWBALL' : 'AVALANCHE';

    const orderedDebts =
      recommendedStrategy === 'AVALANCHE'
        ? [...input.debts].sort((a, b) => Number(b.annualInterestRate) - Number(a.annualInterestRate))
        : [...input.debts].sort((a, b) => Number(a.balance) - Number(b.balance));

    const paycheckActionPlan = input.sampleNextMonthPaycheckAllocations.map((item) => {
      const splitText = item.paycheckAllocations
        .map((p) => `día ${p.day}: ${p.amount} ${input.currency}`)
        .join(', ');
      return `${item.debtAlias} (${item.totalMonthPayment} ${input.currency}/mes): abona ${splitText}.`;
    });

    return {
      recommendedStrategy,
      headline:
        recommendedStrategy === 'AVALANCHE'
          ? `Método Avalancha recomendado: ahorras ${input.interestSavedByAvalanche} ${input.currency} en intereses`
          : 'Método Bola de Nieve recomendado para liberar flujo rápido',
      empatheticGuidance: `Con un excedente mensual estimado de ${input.monthlySurplus} ${input.currency}, puedes liquidar tus deudas en ${
        recommendedStrategy === 'AVALANCHE'
          ? input.avalancheSummary.monthsToDebtFree
          : input.snowballSummary.monthsToDebtFree
      } meses manteniendo todos tus mínimos al día.`,
      paycheckActionPlan:
        paycheckActionPlan.length > 0
          ? paycheckActionPlan
          : ['Aplica tu abono en cada fecha de pago de salario según tu tabla mensual.'],
      prioritySteps: orderedDebts.map((d, index) => ({
        debtAlias: d.alias,
        rationale:
          index === 0
            ? `Prioridad #1 (${d.annualInterestRate}% anual, saldo ${d.balance} ${input.currency}): dirige aquí todo tu excedente disponible.`
            : `Mantén el pago mínimo mensual (${d.minimumPayment} ${input.currency}) mientras liquidas la deuda anterior.`,
      })),
    };
  }

  public async parseBankNotificationText(
    input: AnonymizedNotificationParsePromptInput,
  ): Promise<AIParsedNotificationOutput> {
    return {
      amount: null,
      currency: input.preferredCurrency,
      merchant: null,
      type: 'EXPENSE',
      dateIso: input.referenceDateIso,
      suggestedCategoryName: null,
    };
  }
}
