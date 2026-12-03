import { useMutation, useQuery } from '@tanstack/react-query';
import { type AuthUser, useAppStore } from '../store/app.store';
import type { Currency } from '../utils/formatters';
import { apiRequest } from './api-client';
import { getDemoAccountsOverview } from './demo-data.store';

export type PurchasePaymentMethod = 'CASH' | 'CREDIT_INSTALLMENTS';
export type SimulationRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type DebtStrategy = 'AVALANCHE' | 'SNOWBALL';

export interface AccountItem {
  id: string;
  name: string;
  institution: string | null;
  type: 'CASH' | 'BANK_ACCOUNT' | 'SAVINGS' | 'CREDIT_CARD';
  currency: Currency;
  balance: string;
  creditLimit: string | null;
  cutOffDay: number | null;
  paymentDueDay: number | null;
  interestRate: string | null;
}

export interface AccountsOverviewResponse {
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  totalLiquidBalance: string;
  totalCreditCardDebt: string;
  netWorth: string;
  accounts: AccountItem[];
}

export interface PurchaseSimulationRequest {
  description?: string;
  amount: string;
  currency: Currency;
  paymentMethod: PurchasePaymentMethod;
  cardAccountId?: string | null;
  installmentsCount?: number;
  monthlyInterestRate?: string;
  horizonMonths?: number;
}

export interface PurchaseSimulationResponse {
  preferredCurrency: Currency;
  exchangeRateUsed: string;
  purchase: {
    description?: string;
    originalAmount: string;
    originalCurrency: Currency;
    normalizedAmount: string;
    paymentMethod: PurchasePaymentMethod;
    installmentsCount: number;
    monthlyInterestRate: string;
    monthlyInstallment: string;
    totalPayable: string;
    totalInterest: string;
    cardImpact: {
      cardAccountId: string;
      cardName: string;
      availableCreditBefore: string;
      availableCreditAfter: string;
      fitsWithinCreditLimit: boolean;
    } | null;
  };
  initialLiquidBalance: string;
  horizonMonths: number;
  monthlyProjections: Array<{
    month: string;
    projectedIncome: string;
    fixedExpenses: string;
    budgetReserve: string;
    existingInstallments: string;
    purchaseImpact: string;
    baselineNetCashflow: string;
    withPurchaseNetCashflow: string;
    baselineEndingBalance: string;
    withPurchaseEndingBalance: string;
    paycheckEvents: Array<{ day: number; date: string; sourceName: string; amount: string }>;
  }>;
  riskAssessment: {
    level: SimulationRiskLevel;
    committedIncomePercentage: string;
    debtToIncomePercentage: string;
    hasLiquidityDeficit: boolean;
    exceedsCreditLimit: boolean;
    reasons: string[];
  };
  chartData: {
    labels: string[];
    baselineBalanceSeries: number[];
    simulatedBalanceSeries: number[];
    incomeSeries: number[];
    totalOutflowWithPurchaseSeries: number[];
  };
}

export interface PurchaseAiAdviceResponse {
  provider: string;
  simulation: PurchaseSimulationResponse;
  advice: {
    verdict: 'BUY_NOW_CASH' | 'USE_INSTALLMENTS' | 'WAIT_NEXT_PAYCHECK' | 'AVOID_FOR_NOW';
    headline: string;
    empatheticAnalysis: string;
    recommendedOption: string;
    pros: string[];
    risks: string[];
    actionItems: string[];
  };
}

export interface PaycheckAllocation {
  date: string;
  day: number;
  amount: string;
}

export interface MonthlyDebtPayment {
  accountId: string;
  accountName: string;
  startingBalance: string;
  interestAccrued: string;
  payment: string;
  endingBalance: string;
  isTargetPriority: boolean;
  paycheckAllocations: PaycheckAllocation[];
}

export interface DebtStrategySchedule {
  strategy: DebtStrategy;
  monthsToDebtFree: number;
  isFullyPaidOff: boolean;
  totalPaid: string;
  totalInterestPaid: string;
  firstDebtClearedMonth: number | null;
  payoffOrder: Array<{
    accountId: string;
    accountName: string;
    paidOffInMonth: number | null;
  }>;
  monthlySchedule: Array<{
    monthIndex: number;
    month: string;
    totalPayment: string;
    totalInterest: string;
    remainingTotalDebt: string;
    debtPayments: MonthlyDebtPayment[];
  }>;
}

export interface DebtPlanResponse {
  provider: string;
  currency: Currency;
  exchangeRateUsed: string;
  estimatedMonthlyIncome: string;
  monthlyFixedAndBudgeted: string;
  totalInitialMinimums: string;
  monthlySurplus: string;
  initialDebts: Array<{
    accountId: string;
    accountName: string;
    originalCurrency: Currency;
    balance: string;
    annualInterestRate: string;
    minimumPayment: string;
  }>;
  avalanche: DebtStrategySchedule;
  snowball: DebtStrategySchedule;
  comparison: {
    interestSavedByAvalanche: string;
    monthsSavedByAvalanche: number;
    firstDebtClearedMonthAvalanche: number | null;
    firstDebtClearedMonthSnowball: number | null;
    recommendedMathematicalStrategy: 'AVALANCHE' | 'SNOWBALL' | 'TIE';
  };
  aiAdvice: {
    recommendedStrategy: DebtStrategy;
    headline: string;
    empatheticGuidance: string;
    paycheckActionPlan: string[];
    prioritySteps: Array<{
      debtAlias: string;
      accountId: string | null;
      accountName: string | null;
      rationale: string;
    }>;
  };
}

export interface AuthSessionResponse {
  user: AuthUser;
  tokens: {
    accessToken: string;
    refreshToken: string;
  };
}

// ============================================================================
// Realistic Nicaragua Demo Fallbacks (NIO / USD @ 36.6243) when in Demo Mode
// ============================================================================

const DEMO_RATE = 36.6243;

function buildDemoSimulation(
  req: PurchaseSimulationRequest,
  preferredCurrency: Currency,
): PurchaseSimulationResponse {
  const rawAmt = Math.max(0.01, Number(req.amount) || 0);
  const normalizedAmt =
    req.currency === preferredCurrency
      ? rawAmt
      : req.currency === 'USD'
        ? rawAmt * DEMO_RATE
        : rawAmt / DEMO_RATE;

  const factor = preferredCurrency === 'USD' ? 1 / DEMO_RATE : 1;
  const monthlyIncome = 32000 * factor;
  const fixedExpenses = 9500 * factor;
  const budgetReserve = 5500 * factor;
  const existingInstallments = 2000 * factor;
  const initialLiquid = 24500 * factor;

  const installments = req.paymentMethod === 'CASH' ? 1 : Math.max(1, req.installmentsCount ?? 6);
  const monthlyRate = Math.max(0, Number(req.monthlyInterestRate ?? '0') / 100);

  let monthlyInstallment = normalizedAmt;
  if (req.paymentMethod === 'CREDIT_INSTALLMENTS') {
    if (monthlyRate === 0) {
      monthlyInstallment = normalizedAmt / installments;
    } else if (installments === 1) {
      monthlyInstallment = normalizedAmt * (1 + monthlyRate);
    } else {
      const f = Math.pow(1 + monthlyRate, installments);
      monthlyInstallment = (normalizedAmt * monthlyRate * f) / (f - 1);
    }
  }

  const totalPayable =
    req.paymentMethod === 'CASH' ? normalizedAmt : monthlyInstallment * installments;
  const totalInterest = Math.max(0, totalPayable - normalizedAmt);

  const now = new Date();
  const labels: string[] = [];
  const baselineBalanceSeries: number[] = [];
  const simulatedBalanceSeries: number[] = [];
  const incomeSeries: number[] = [];
  const totalOutflowWithPurchaseSeries: number[] = [];
  const monthlyProjections: PurchaseSimulationResponse['monthlyProjections'] = [];

  let runBase = initialLiquid;
  let runSim = initialLiquid;
  let hasLiquidityDeficit = false;

  for (let i = 0; i < 6; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    const monthStr = d.toISOString().slice(0, 7);
    const exInst = i < 3 ? existingInstallments : 0;
    const pImpact =
      req.paymentMethod === 'CASH'
        ? i === 0
          ? normalizedAmt
          : 0
        : i < installments
          ? monthlyInstallment
          : 0;

    const baseOut = fixedExpenses + budgetReserve + exInst;
    const simOut = baseOut + pImpact;
    const baseNet = monthlyIncome - baseOut;
    const simNet = monthlyIncome - simOut;
    runBase += baseNet;
    runSim += simNet;
    if (runSim < 0) hasLiquidityDeficit = true;

    labels.push(monthStr);
    baselineBalanceSeries.push(Number(runBase.toFixed(2)));
    simulatedBalanceSeries.push(Number(runSim.toFixed(2)));
    incomeSeries.push(Number(monthlyIncome.toFixed(2)));
    totalOutflowWithPurchaseSeries.push(Number(simOut.toFixed(2)));

    monthlyProjections.push({
      month: monthStr,
      projectedIncome: monthlyIncome.toFixed(2),
      fixedExpenses: fixedExpenses.toFixed(2),
      budgetReserve: budgetReserve.toFixed(2),
      existingInstallments: exInst.toFixed(2),
      purchaseImpact: pImpact.toFixed(2),
      baselineNetCashflow: baseNet.toFixed(2),
      withPurchaseNetCashflow: simNet.toFixed(2),
      baselineEndingBalance: runBase.toFixed(2),
      withPurchaseEndingBalance: runSim.toFixed(2),
      paycheckEvents: [
        { day: 15, date: `${monthStr}-15`, sourceName: 'Quincena 1', amount: (monthlyIncome / 2).toFixed(2) },
        { day: 30, date: `${monthStr}-28`, sourceName: 'Quincena 2', amount: (monthlyIncome / 2).toFixed(2) },
      ],
    });
  }

  const m0Impact = req.paymentMethod === 'CASH' ? normalizedAmt : monthlyInstallment;
  const committedPct = ((fixedExpenses + budgetReserve + existingInstallments + m0Impact) / monthlyIncome) * 100;
  const dtiPct =
    ((existingInstallments + (req.paymentMethod === 'CREDIT_INSTALLMENTS' ? monthlyInstallment : 0)) /
      monthlyIncome) *
    100;

  let level: SimulationRiskLevel = 'LOW';
  const reasons: string[] = [];
  if (hasLiquidityDeficit || committedPct > 75) {
    level = 'HIGH';
    reasons.push(
      hasLiquidityDeficit
        ? 'Tu liquidez proyectada cae por debajo de cero en los próximos 6 meses.'
        : `Comprometes el ${committedPct.toFixed(1)}% de tu ingreso mensual (umbral crítico > 75%).`,
    );
  } else if (committedPct > 50) {
    level = 'MEDIUM';
    reasons.push(
      `El ${committedPct.toFixed(1)}% de tu ingreso mensual quedará comprometido (precaución moderada).`,
    );
  } else {
    reasons.push(
      `Solo comprometes el ${committedPct.toFixed(1)}% de tu ingreso mensual manteniendo liquidez saludable.`,
    );
  }

  return {
    preferredCurrency,
    exchangeRateUsed: DEMO_RATE.toFixed(4),
    purchase: {
      ...(req.description ? { description: req.description } : {}),
      originalAmount: rawAmt.toFixed(2),
      originalCurrency: req.currency,
      normalizedAmount: normalizedAmt.toFixed(2),
      paymentMethod: req.paymentMethod,
      installmentsCount: installments,
      monthlyInterestRate: (monthlyRate * 100).toFixed(2),
      monthlyInstallment: monthlyInstallment.toFixed(2),
      totalPayable: totalPayable.toFixed(2),
      totalInterest: totalInterest.toFixed(2),
      cardImpact: null,
    },
    initialLiquidBalance: initialLiquid.toFixed(2),
    horizonMonths: 6,
    monthlyProjections,
    riskAssessment: {
      level,
      committedIncomePercentage: committedPct.toFixed(2),
      debtToIncomePercentage: dtiPct.toFixed(2),
      hasLiquidityDeficit,
      exceedsCreditLimit: false,
      reasons,
    },
    chartData: {
      labels,
      baselineBalanceSeries,
      simulatedBalanceSeries,
      incomeSeries,
      totalOutflowWithPurchaseSeries,
    },
  };
}

function buildDemoPurchaseAdvice(
  sim: PurchaseSimulationResponse,
): PurchaseAiAdviceResponse {
  const { level, committedIncomePercentage } = sim.riskAssessment;
  const currency = sim.preferredCurrency;

  if (level === 'HIGH') {
    return {
      provider: 'demo-local-advisor',
      simulation: sim,
      advice: {
        verdict: 'AVOID_FOR_NOW',
        headline: 'Mejor posponer esta compra por ahora',
        empatheticAnalysis: `Esta operación elevaría tu compromiso mensual al ${committedIncomePercentage}%, reduciendo peligrosamente tu margen de maniobra ante imprevistos.`,
        recommendedOption:
          'Ahorra durante tus próximas 2 quincenas o evalúa un plan Tasa 0 a 12 meses con cuota menor.',
        pros: ['Proteges tu fondo de liquidez', 'Evitas intereses moratorios en tarjetas'],
        risks: ['Alta presión de flujo en el primer mes', 'Poco margen para emergencias'],
        actionItems: [
          'Destina un 15% de tu próxima quincena a una meta dedicada para esta compra.',
          'Vuelve a simular con 12 cuotas sin intereses para comparar.',
        ],
      },
    };
  }

  if (level === 'MEDIUM') {
    return {
      provider: 'demo-local-advisor',
      simulation: sim,
      advice: {
        verdict:
          sim.purchase.paymentMethod === 'CREDIT_INSTALLMENTS'
            ? 'USE_INSTALLMENTS'
            : 'WAIT_NEXT_PAYCHECK',
        headline: 'Viable si proteges tu quincena actual',
        empatheticAnalysis: `Tienes capacidad para cubrir la compra (${sim.purchase.normalizedAmount} ${currency}), pero ocupará el ${committedIncomePercentage}% de tus ingresos del mes.`,
        recommendedOption:
          sim.purchase.paymentMethod === 'CASH'
            ? 'Conviene esperar a tu próxima quincena (día 15 o 30) para no bajar tu saldo disponible.'
            : `Las ${sim.purchase.installmentsCount} cuotas de ${sim.purchase.monthlyInstallment} ${currency} son manejables si mantienes tus gastos variables controlados.`,
        pros: ['Flujo neto positivo durante los próximos 6 meses', 'No compromete pagos mínimos'],
        risks: ['Margen ajustado si surge un gasto médico o del hogar'],
        actionItems: [
          'Programa recordatorio antes de la fecha de corte de tu tarjeta.',
          'Evita sumar otras compras en cuotas mientras liquidas esta.',
        ],
      },
    };
  }

  return {
    provider: 'demo-local-advisor',
    simulation: sim,
    advice: {
      verdict:
        sim.purchase.paymentMethod === 'CREDIT_INSTALLMENTS'
          ? 'USE_INSTALLMENTS'
          : 'BUY_NOW_CASH',
      headline: 'Compra saludable dentro de tu liquidez',
      empatheticAnalysis: `Tu proyección a 6 meses mantiene un crecimiento estable de saldo con solo el ${committedIncomePercentage}% de tu ingreso comprometido.`,
      recommendedOption:
        sim.purchase.paymentMethod === 'CASH'
          ? `Pagar de contado (${sim.purchase.normalizedAmount} ${currency}) te evita cualquier deuda futura.`
          : `Diferir en ${sim.purchase.installmentsCount} cuotas (${sim.purchase.monthlyInstallment} ${currency}/mes) preserva tu efectivo disponible.`,
      pros: ['Holgura financiera intacta', 'Cero riesgo de sobregiro a 6 meses'],
      risks: ['Recuerda registrar la compra inmediatamente en TrackWise'],
      actionItems: ['Confirma la transacción para mantener actualizados tus presupuestos.'],
    },
  };
}

function buildDemoDebtPlan(
  preferredCurrency: Currency,
  extraSurplusOverride?: string,
): DebtPlanResponse {
  const factor = preferredCurrency === 'USD' ? 1 / DEMO_RATE : 1;
  const extraSurplus =
    extraSurplusOverride && Number(extraSurplusOverride) >= 0
      ? Number(extraSurplusOverride)
      : 3500 * factor;

  const baseDebts = [
    {
      accountId: 'demo-card-1',
      accountName: 'Visa Clásica BAC',
      originalCurrency: preferredCurrency,
      balance: 16500 * factor,
      annualInterestRate: 45,
      minPct: 5,
    },
    {
      accountId: 'demo-card-2',
      accountName: 'Mastercard Banpro',
      originalCurrency: preferredCurrency,
      balance: 5000 * factor,
      annualInterestRate: 28,
      minPct: 5,
    },
  ];

  const simulateLocal = (strategy: DebtStrategy): DebtStrategySchedule => {
    const working = baseDebts.map((d) => ({
      ...d,
      bal: d.balance,
      paidOffInMonth: null as number | null,
    }));
    const floor = preferredCurrency === 'NIO' ? 200 : 10;
    const initialMins = working.reduce(
      (s, d) => s + Math.min(d.bal, Math.max(floor, d.bal * (d.minPct / 100))),
      0,
    );
    const poolBase = initialMins + extraSurplus;

    const monthlySchedule: DebtStrategySchedule['monthlySchedule'] = [];
    let totalPaid = 0;
    let totalInterest = 0;
    let firstCleared: number | null = null;
    const now = new Date();

    for (let m = 0; m < 48; m++) {
      const active = working.filter((d) => d.bal > 0.005);
      if (active.length === 0) break;

      const dateObj = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + m, 1));
      const monthStr = dateObj.toISOString().slice(0, 7);
      const maxDay = new Date(
        Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth() + 1, 0),
      ).getUTCDate();
      const payDay2 = Math.min(30, maxDay);

      const prioritized = [...active].sort((a, b) =>
        strategy === 'AVALANCHE'
          ? b.annualInterestRate - a.annualInterestRate
          : a.bal - b.bal,
      );
      const targetId = prioritized[0]!.accountId;

      const interestMap = new Map<string, number>();
      const payMap = new Map<string, number>();
      let minsSum = 0;
      let monthInt = 0;

      for (const d of active) {
        const interest = Number(((d.bal * (d.annualInterestRate / 100)) / 12).toFixed(2));
        const minPay = Number(
          Math.min(d.bal + interest, Math.max(floor, d.bal * (d.minPct / 100))).toFixed(2),
        );
        interestMap.set(d.accountId, interest);
        payMap.set(d.accountId, minPay);
        minsSum += minPay;
        monthInt += interest;
      }

      let extra = Math.max(0, poolBase - minsSum);
      for (const d of prioritized) {
        if (extra <= 0) break;
        const interest = interestMap.get(d.accountId)!;
        const assigned = payMap.get(d.accountId)!;
        const headroom = Math.max(0, d.bal + interest - assigned);
        const add = Math.min(extra, headroom);
        payMap.set(d.accountId, Number((assigned + add).toFixed(2)));
        extra = Math.max(0, extra - add);
      }

      const debtPayments: MonthlyDebtPayment[] = [];
      let monthPay = 0;
      let remTotal = 0;

      for (const d of active) {
        const start = d.bal;
        const interest = interestMap.get(d.accountId)!;
        const payment = payMap.get(d.accountId)!;
        const end = Math.max(0, Number((start + interest - payment).toFixed(2)));
        d.bal = end;
        totalPaid += payment;
        totalInterest += interest;
        monthPay += payment;
        remTotal += end;

        if (end <= 0.005 && d.paidOffInMonth === null) {
          d.bal = 0;
          d.paidOffInMonth = m + 1;
          if (firstCleared === null) firstCleared = m + 1;
        }

        const q1 = Number((payment / 2).toFixed(2));
        const q2 = Number((payment - q1).toFixed(2));

        debtPayments.push({
          accountId: d.accountId,
          accountName: d.accountName,
          startingBalance: start.toFixed(2),
          interestAccrued: interest.toFixed(2),
          payment: payment.toFixed(2),
          endingBalance: d.bal.toFixed(2),
          isTargetPriority: d.accountId === targetId,
          paycheckAllocations: [
            { date: `${monthStr}-15`, day: 15, amount: q1.toFixed(2) },
            {
              date: `${monthStr}-${String(payDay2).padStart(2, '0')}`,
              day: payDay2,
              amount: q2.toFixed(2),
            },
          ],
        });
      }

      monthlySchedule.push({
        monthIndex: m + 1,
        month: monthStr,
        totalPayment: monthPay.toFixed(2),
        totalInterest: monthInt.toFixed(2),
        remainingTotalDebt: remTotal.toFixed(2),
        debtPayments,
      });
    }

    return {
      strategy,
      monthsToDebtFree: monthlySchedule.length,
      isFullyPaidOff: working.every((d) => d.bal === 0),
      totalPaid: totalPaid.toFixed(2),
      totalInterestPaid: totalInterest.toFixed(2),
      firstDebtClearedMonth: firstCleared,
      payoffOrder: working
        .slice()
        .sort((a, b) => (a.paidOffInMonth ?? 999) - (b.paidOffInMonth ?? 999))
        .map((d) => ({
          accountId: d.accountId,
          accountName: d.accountName,
          paidOffInMonth: d.paidOffInMonth,
        })),
      monthlySchedule,
    };
  };

  const avalanche = simulateLocal('AVALANCHE');
  const snowball = simulateLocal('SNOWBALL');
  const saved = Number(snowball.totalInterestPaid) - Number(avalanche.totalInterestPaid);

  return {
    provider: 'demo-local-advisor',
    currency: preferredCurrency,
    exchangeRateUsed: DEMO_RATE.toFixed(4),
    estimatedMonthlyIncome: (32000 * factor).toFixed(2),
    monthlyFixedAndBudgeted: (15000 * factor).toFixed(2),
    totalInitialMinimums: (1075 * factor).toFixed(2),
    monthlySurplus: extraSurplus.toFixed(2),
    initialDebts: baseDebts.map((d) => ({
      accountId: d.accountId,
      accountName: d.accountName,
      originalCurrency: d.originalCurrency,
      balance: d.balance.toFixed(2),
      annualInterestRate: d.annualInterestRate.toFixed(2),
      minimumPayment: Math.max(preferredCurrency === 'NIO' ? 200 : 10, d.balance * 0.05).toFixed(2),
    })),
    avalanche,
    snowball,
    comparison: {
      interestSavedByAvalanche: Math.max(0, saved).toFixed(2),
      monthsSavedByAvalanche: snowball.monthsToDebtFree - avalanche.monthsToDebtFree,
      firstDebtClearedMonthAvalanche: avalanche.firstDebtClearedMonth,
      firstDebtClearedMonthSnowball: snowball.firstDebtClearedMonth,
      recommendedMathematicalStrategy: saved > 0 ? 'AVALANCHE' : 'TIE',
    },
    aiAdvice: {
      recommendedStrategy: 'AVALANCHE',
      headline: `Método Avalancha te ahorra ${Math.max(0, saved).toFixed(2)} ${preferredCurrency} en intereses`,
      empatheticGuidance:
        'Atacar primero tu Visa Clásica BAC (45% anual) reduce el costo financiero total mientras mantienes al día el mínimo de tu Mastercard Banpro. Si prefieres ver una tarjeta en cero en el mes 2 para ganar impulso emocional, Bola de Nieve también es una gran alternativa.',
      paycheckActionPlan: [
        'Divide tu abono en dos pagos automáticos el día 15 y el día 30 apenas recibas tu salario.',
        'Cuando liquides la primera tarjeta, conserva ese mismo monto y súmalo al abono de la siguiente.',
      ],
      prioritySteps: [
        {
          debtAlias: 'DEBT_1',
          accountId: 'demo-card-1',
          accountName: 'Visa Clásica BAC',
          rationale: 'Tasa anual más alta (45%): concentrar aquí el excedente maximiza tu ahorro.',
        },
        {
          debtAlias: 'DEBT_2',
          accountId: 'demo-card-2',
          accountName: 'Mastercard Banpro',
          rationale: 'Mantén su pago mínimo puntual y liquídala con el monto liberado.',
        },
      ],
    },
  };
}

// ============================================================================
// Auth + TanStack Query Hooks
// ============================================================================

export async function loginRequest(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: payload,
    requiresAuth: false,
  });
}

export async function registerRequest(payload: {
  email: string;
  password: string;
  fullName: string;
  preferredCurrency: Currency;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: payload,
    requiresAuth: false,
  });
}

export async function googleAuthRequest(payload: {
  idToken?: string;
  accessToken?: string;
  preferredCurrency?: Currency;
}): Promise<AuthSessionResponse & { isNewUser?: boolean }> {
  return apiRequest<AuthSessionResponse & { isNewUser?: boolean }>('/api/v1/auth/google', {
    method: 'POST',
    body: payload,
    requiresAuth: false,
  });
}

export function useAccountsQuery() {
  const { isDemoMode, displayCurrency } = useAppStore();
  return useQuery({
    queryKey: ['accounts', isDemoMode, displayCurrency],
    queryFn: async () => {
      if (isDemoMode) {
        return getDemoAccountsOverview(displayCurrency);
      }
      return apiRequest<AccountsOverviewResponse>('/api/v1/accounts');
    },
  });
}

export function usePurchaseSimulationMutation() {
  const { isDemoMode, displayCurrency } = useAppStore();
  return useMutation({
    mutationFn: async (payload: PurchaseSimulationRequest) => {
      if (isDemoMode) {
        return buildDemoSimulation(payload, displayCurrency);
      }
      return apiRequest<PurchaseSimulationResponse>('/simulations/purchase', {
        method: 'POST',
        body: payload,
      });
    },
  });
}

export function usePurchaseAiAdviceMutation() {
  const { isDemoMode, displayCurrency } = useAppStore();
  return useMutation({
    mutationFn: async (payload: PurchaseSimulationRequest) => {
      if (isDemoMode) {
        const sim = buildDemoSimulation(payload, displayCurrency);
        return buildDemoPurchaseAdvice(sim);
      }
      return apiRequest<PurchaseAiAdviceResponse>('/ai/financial-advice', {
        method: 'POST',
        body: payload,
      });
    },
  });
}

export function useDebtPlanQuery(monthlySurplusOverride?: string) {
  const { isDemoMode, displayCurrency } = useAppStore();
  return useQuery({
    queryKey: ['debt-plan', isDemoMode, displayCurrency, monthlySurplusOverride ?? 'auto'],
    queryFn: async () => {
      if (isDemoMode) {
        return buildDemoDebtPlan(displayCurrency, monthlySurplusOverride);
      }
      return apiRequest<DebtPlanResponse>('/ai/debt-plan', {
        method: 'POST',
        body: monthlySurplusOverride ? { monthlySurplusOverride } : {},
      });
    },
  });
}
