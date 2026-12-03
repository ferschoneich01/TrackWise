import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenContainer } from '../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../src/components/ui/SurfaceCard';
import {
  useCategoriesQuery,
  useCreateTransactionMutation,
  useImportStatementPreviewMutation,
  useParseNotificationTextMutation,
} from '../src/services/core-finance.hooks';
import type {
  ParseTextResponse,
  StatementPreviewResponse,
} from '../src/services/demo-data.store';
import { useAccountsQuery } from '../src/services/finance-api';
import { useAppStore } from '../src/store/app.store';
import { radii, spacing, useAppTheme } from '../src/theme/theme';
import {
  type Currency,
  currencySymbol,
  formatCurrency,
  formatSpanishDate,
} from '../src/utils/formatters';

type IngestMode = 'SMS' | 'STATEMENT';
type StatementFormat = 'AUTO' | 'CSV' | 'PDF_TEXT';

const MODE_OPTIONS = [
  { value: 'SMS' as const, label: 'Alerta SMS / Correo' },
  { value: 'STATEMENT' as const, label: 'Estado CSV / PDF' },
];

const FORMAT_OPTIONS = [
  { value: 'AUTO' as const, label: 'Auto' },
  { value: 'CSV' as const, label: 'CSV' },
  { value: 'PDF_TEXT' as const, label: 'Texto PDF' },
];

const SAMPLE_BAC_SMS =
  'BAC Credomatic: Notificación de compra aprobada en LA COLONIA por C$ 1,450.75 el 02/12/2026 con tarjeta *4532.';

function buildSampleCsv(): string {
  const month = new Date().toISOString().slice(0, 7);
  return [
    'Fecha,Comercio,Monto,Moneda',
    `${month}-02,La Colonia,2450.75,NIO`,
    `${month}-05,Farmacia Kielsa,420.00,NIO`,
    `${month}-06,Uber Trip Managua,12.50,USD`,
  ].join('\n');
}

export default function IngestModalScreen() {
  const { colors } = useAppTheme();
  const displayCurrency = useAppStore((s) => s.displayCurrency);

  const accountsQuery = useAccountsQuery();
  const categoriesQuery = useCategoriesQuery();
  const parseTextMutation = useParseNotificationTextMutation();
  const previewStatementMutation = useImportStatementPreviewMutation();
  const createTxMutation = useCreateTransactionMutation();

  const accounts = accountsQuery.data?.accounts ?? [];
  const categories = categoriesQuery.data ?? [];

  const [mode, setMode] = useState<IngestMode>('SMS');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Tab 1: SMS / Email Notification state
  const [rawAlertText, setRawAlertText] = useState<string>('');
  const [parsedResult, setParsedResult] = useState<ParseTextResponse | null>(null);
  const [draftAmount, setDraftAmount] = useState<string>('');
  const [draftCurrency, setDraftCurrency] = useState<Currency>('NIO');
  const [draftMerchant, setDraftMerchant] = useState<string>('');
  const [draftDate, setDraftDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [draftAccountId, setDraftAccountId] = useState<string>('');
  const [draftCategoryId, setDraftCategoryId] = useState<string | null>(null);

  // Tab 2: Statement CSV / PDF Text state
  const [statementFormat, setStatementFormat] = useState<StatementFormat>('AUTO');
  const [statementText, setStatementText] = useState<string>('');
  const [statementAccountId, setStatementAccountId] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<StatementPreviewResponse | null>(null);
  const [selectedRows, setSelectedRows] = useState<Record<number, boolean>>({});
  const [isBatchSaving, setIsBatchSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!statementAccountId && accounts.length > 0) {
      setStatementAccountId(accounts[0]!.id);
    }
    if (!draftAccountId && accounts.length > 0) {
      setDraftAccountId(accounts[0]!.id);
    }
  }, [accounts, draftAccountId, statementAccountId]);

  const handleAnalyzeAlert = async () => {
    const trimmed = rawAlertText.trim();
    if (!trimmed) {
      setErrorMsg('Pega primero el texto del SMS, correo o notificación bancaria.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const result = await parseTextMutation.mutateAsync({ text: trimmed });
      setParsedResult(result);
      setDraftAmount(result.draft.amount ?? '');
      setDraftCurrency(result.draft.currency);
      setDraftMerchant(result.draft.merchant ?? '');
      setDraftDate(result.draft.date);
      setDraftAccountId(result.draft.matchedAccountId ?? accounts[0]?.id ?? '');
      setDraftCategoryId(result.draft.suggestedCategoryId);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo analizar la notificación bancaria.',
      );
    }
  };

  const handleConfirmSmsDraft = async () => {
    const numeric = Number(draftAmount.replace(/,/g, '').trim());
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setErrorMsg('Verifica que el monto detectado sea válido y mayor a cero.');
      return;
    }
    if (!draftAccountId) {
      setErrorMsg('Selecciona una cuenta o tarjeta para registrar este movimiento.');
      return;
    }

    setErrorMsg(null);
    try {
      await createTxMutation.mutateAsync({
        accountId: draftAccountId,
        categoryId: draftCategoryId,
        type: parsedResult?.draft.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        amount: numeric.toFixed(2),
        currency: draftCurrency,
        merchant: draftMerchant.trim() || 'Comercio bancario',
        description: draftMerchant.trim() || 'Alerta bancaria importada',
        transactionDate: draftDate,
        ingestionSource: 'TEXT_PASTE',
      });

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      router.back();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar el borrador de transacción.',
      );
    }
  };

  const handlePreviewStatement = async () => {
    const trimmed = statementText.trim();
    if (!trimmed) {
      setErrorMsg('Pega el contenido CSV o el texto copiado de tu estado de cuenta.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const preview = await previewStatementMutation.mutateAsync({
        content: trimmed,
        format: statementFormat,
        accountId: statementAccountId || null,
        defaultCurrency: displayCurrency,
      });

      setPreviewResult(preview);
      const initialSelection: Record<number, boolean> = {};
      for (const item of preview.items) {
        initialSelection[item.rowNumber] = !item.isDuplicate;
      }
      setSelectedRows(initialSelection);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo procesar la vista previa del archivo.',
      );
    }
  };

  const toggleRowSelection = (rowNumber: number) => {
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    setSelectedRows((prev) => ({ ...prev, [rowNumber]: !prev[rowNumber] }));
  };

  const selectedItems = (previewResult?.items ?? []).filter(
    (item) => selectedRows[item.rowNumber] === true,
  );

  const handleConfirmStatementImport = async () => {
    if (selectedItems.length === 0) {
      setErrorMsg('Selecciona al menos un movimiento nuevo para importar.');
      return;
    }
    const targetAccId = statementAccountId || previewResult?.accountId || accounts[0]?.id;
    if (!targetAccId) {
      setErrorMsg('Selecciona una cuenta destino antes de importar.');
      return;
    }

    setErrorMsg(null);
    setIsBatchSaving(true);
    try {
      for (const item of selectedItems) {
        await createTxMutation.mutateAsync({
          accountId: targetAccId,
          categoryId: item.suggestedCategoryId,
          type: item.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
          amount: item.amount,
          currency: item.currency,
          merchant: item.merchant,
          description: item.description,
          transactionDate: item.date,
          ingestionSource: 'STATEMENT_FILE',
        });
      }

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setSuccessMsg(`Se importaron ${selectedItems.length} movimientos correctamente.`);
      setPreviewResult(null);
      setStatementText('');
      setTimeout(() => {
        router.back();
      }, 650);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al importar uno o más movimientos.',
      );
    } finally {
      setIsBatchSaving(false);
    }
  };

  return (
    <ScreenContainer>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={[
            styles.iconCircle,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Cerrar ingesta"
        >
          <Ionicons name="close" size={20} color={colors.textPrimary} />
        </Pressable>

        <Text style={[styles.topTitle, { color: colors.textPrimary }]}>
          Ingesta inteligente
        </Text>

        <View style={styles.topSpacer} />
      </View>

      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Compatible con alertas de BAC, Banpro, LAFISE y Ficohsa en C$ y US$.
      </Text>

      <SegmentedControl
        options={MODE_OPTIONS}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setErrorMsg(null);
          setSuccessMsg(null);
        }}
      />

      {errorMsg ? (
        <View style={[styles.banner, { backgroundColor: colors.riskHighBg }]}>
          <Ionicons name="alert-circle" size={16} color={colors.riskHigh} />
          <Text style={[styles.bannerText, { color: colors.riskHigh }]}>{errorMsg}</Text>
        </View>
      ) : null}

      {successMsg ? (
        <View style={[styles.banner, { backgroundColor: colors.riskLowBg }]}>
          <Ionicons name="checkmark-circle" size={16} color={colors.riskLow} />
          <Text style={[styles.bannerText, { color: colors.riskLow }]}>{successMsg}</Text>
        </View>
      ) : null}

      {mode === 'SMS' ? (
        <>
          <SurfaceCard>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Pega tu SMS o correo bancario
              </Text>
              <Pressable
                onPress={() => {
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  setRawAlertText(SAMPLE_BAC_SMS);
                  setErrorMsg(null);
                }}
                style={[styles.samplePill, { backgroundColor: colors.accentSoft }]}
              >
                <Text style={[styles.samplePillText, { color: colors.accent }]}>
                  Ejemplo BAC
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={rawAlertText}
              onChangeText={(txt) => {
                setRawAlertText(txt);
                setErrorMsg(null);
              }}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              placeholder="Ej. BAC Credomatic: Compra en LA COLONIA por C$ 1,450.75 el 02/12/2026 con tarjeta *4532"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.multilineInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Pressable
              onPress={() => void handleAnalyzeAlert()}
              disabled={parseTextMutation.isPending}
              style={[
                styles.primaryButton,
                {
                  backgroundColor: colors.accent,
                  opacity: parseTextMutation.isPending ? 0.65 : 1,
                },
              ]}
            >
              {parseTextMutation.isPending ? (
                <ActivityIndicator size="small" color={colors.accentText} />
              ) : (
                <>
                  <Ionicons name="sparkles-outline" size={18} color={colors.accentText} />
                  <Text style={[styles.primaryButtonText, { color: colors.accentText }]}>
                    Analizar alerta
                  </Text>
                </>
              )}
            </Pressable>
          </SurfaceCard>

          {parsedResult ? (
            <SurfaceCard delayMs={40}>
              <View style={styles.cardTitleRow}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Borrador detectado
                </Text>
                <View style={styles.metaBadgesRow}>
                  {parsedResult.meta.detectedInstitution ? (
                    <View style={[styles.metaBadge, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.metaBadgeText, { color: colors.accent }]}>
                        {parsedResult.meta.detectedInstitution}
                      </Text>
                    </View>
                  ) : null}
                  <View style={[styles.metaBadge, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[styles.metaBadgeText, { color: colors.textSecondary }]}>
                      {parsedResult.meta.parserUsed === 'REGEX' ? 'Regex' : 'IA Fallback'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Editable Amount + Currency */}
              <View style={styles.draftRow}>
                <Pressable
                  onPress={() => {
                    if (Platform.OS !== 'web') void Haptics.selectionAsync();
                    setDraftCurrency((c) => (c === 'NIO' ? 'USD' : 'NIO'));
                  }}
                  style={[
                    styles.currChip,
                    { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.currChipText, { color: colors.accent }]}>
                    {currencySymbol(draftCurrency)}
                  </Text>
                </Pressable>
                <TextInput
                  value={draftAmount}
                  onChangeText={setDraftAmount}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.draftInput,
                    styles.draftAmountInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              <TextInput
                value={draftMerchant}
                onChangeText={setDraftMerchant}
                placeholder="Comercio"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.draftInput,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <View style={styles.infoStrip}>
                <Text style={[styles.infoStripText, { color: colors.textSecondary }]}>
                  Fecha: {formatSpanishDate(draftDate)}
                </Text>
                {parsedResult.draft.cardLast4 ? (
                  <Text style={[styles.infoStripText, { color: colors.accent }]}>
                    Tarjeta *{parsedResult.draft.cardLast4}
                  </Text>
                ) : null}
              </View>

              {/* Category selector */}
              <Text style={[styles.microLabel, { color: colors.textMuted }]}>
                Categoría sugerida
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalPills}
              >
                {categories
                  .filter((c) => c.type === 'EXPENSE' || c.type === 'INCOME')
                  .map((cat) => {
                    const active = cat.id === draftCategoryId;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setDraftCategoryId(cat.id)}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.choicePillText,
                            { color: active ? colors.accent : colors.textSecondary },
                          ]}
                        >
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
              </ScrollView>

              {/* Account selector */}
              <Text style={[styles.microLabel, { color: colors.textMuted }]}>
                Cuenta / tarjeta destino
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalPills}
              >
                {accounts.map((acc) => {
                  const active = acc.id === draftAccountId;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => setDraftAccountId(acc.id)}
                      style={[
                        styles.choicePill,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choicePillText,
                          { color: active ? colors.accent : colors.textSecondary },
                        ]}
                      >
                        {acc.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Pressable
                onPress={() => void handleConfirmSmsDraft()}
                disabled={createTxMutation.isPending}
                style={[
                  styles.confirmCta,
                  {
                    backgroundColor: colors.riskLow,
                    opacity: createTxMutation.isPending ? 0.65 : 1,
                  },
                ]}
              >
                {createTxMutation.isPending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                    <Text style={styles.confirmCtaText}>Confirmar y guardar en 1 toque</Text>
                  </>
                )}
              </Pressable>
            </SurfaceCard>
          ) : null}
        </>
      ) : (
        <>
          <SurfaceCard>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                Estado de cuenta (CSV o PDF)
              </Text>
              <Pressable
                onPress={() => {
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  setStatementFormat('CSV');
                  setStatementText(buildSampleCsv());
                  setErrorMsg(null);
                }}
                style={[styles.samplePill, { backgroundColor: colors.accentSoft }]}
              >
                <Text style={[styles.samplePillText, { color: colors.accent }]}>
                  Ejemplo CSV
                </Text>
              </Pressable>
            </View>

            <SegmentedControl
              options={FORMAT_OPTIONS}
              value={statementFormat}
              onChange={setStatementFormat}
            />

            <Text style={[styles.microLabel, { color: colors.textMuted }]}>
              Cuenta para asociar movimientos
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalPills}
            >
              {accounts.map((acc) => {
                const active = acc.id === statementAccountId;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setStatementAccountId(acc.id)}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choicePillText,
                        { color: active ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {acc.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              value={statementText}
              onChangeText={(txt) => {
                setStatementText(txt);
                setErrorMsg(null);
              }}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
              placeholder={'Fecha,Comercio,Monto,Moneda\n2026-12-05,Farmacia Kielsa,420.00,NIO'}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.multilineInput,
                styles.codeInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
            />

            <Pressable
              onPress={() => void handlePreviewStatement()}
              disabled={previewStatementMutation.isPending}
              style={[
                styles.primaryButton,
                {
                  backgroundColor: colors.accent,
                  opacity: previewStatementMutation.isPending ? 0.65 : 1,
                },
              ]}
            >
              {previewStatementMutation.isPending ? (
                <ActivityIndicator size="small" color={colors.accentText} />
              ) : (
                <>
                  <Ionicons name="document-text-outline" size={18} color={colors.accentText} />
                  <Text style={[styles.primaryButtonText, { color: colors.accentText }]}>
                    Previsualizar y detectar duplicados
                  </Text>
                </>
              )}
            </Pressable>
          </SurfaceCard>

          {previewResult ? (
            <SurfaceCard delayMs={40}>
              <View style={styles.cardTitleRow}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Vista previa ({previewResult.detectedFormat})
                </Text>
                <Text style={[styles.microLabel, { color: colors.textMuted }]}>
                  {previewResult.summary.totalParsed} detectados
                </Text>
              </View>

              {/* Summary Counters */}
              <View style={styles.countersRow}>
                <View style={[styles.counterBox, { backgroundColor: colors.riskLowBg }]}>
                  <Text style={[styles.counterNum, { color: colors.riskLow }]}>
                    {previewResult.summary.readyToImportCount}
                  </Text>
                  <Text style={[styles.counterLbl, { color: colors.riskLow }]}>Listos</Text>
                </View>

                <View style={[styles.counterBox, { backgroundColor: colors.riskMediumBg }]}>
                  <Text style={[styles.counterNum, { color: colors.riskMedium }]}>
                    {previewResult.summary.duplicateCount}
                  </Text>
                  <Text style={[styles.counterLbl, { color: colors.riskMedium }]}>Duplicados</Text>
                </View>

                <View style={[styles.counterBox, { backgroundColor: colors.surfaceMuted }]}>
                  <Text style={[styles.counterSmallAmt, { color: colors.textPrimary }]}>
                    {formatCurrency(previewResult.summary.totalAmountByCurrency.NIO, 'NIO')}
                  </Text>
                  <Text style={[styles.counterSmallAmt, { color: colors.textSecondary }]}>
                    {formatCurrency(previewResult.summary.totalAmountByCurrency.USD, 'USD')}
                  </Text>
                </View>
              </View>

              {/* Row Preview List */}
              <View style={styles.previewList}>
                {previewResult.items.map((item) => {
                  const checked = selectedRows[item.rowNumber] === true;
                  return (
                    <Pressable
                      key={`${item.rowNumber}-${item.fingerprint}`}
                      onPress={() => toggleRowSelection(item.rowNumber)}
                      style={[
                        styles.previewItem,
                        {
                          backgroundColor: item.isDuplicate
                            ? colors.riskMediumBg
                            : checked
                              ? colors.surfaceMuted
                              : colors.surface,
                          borderColor: item.isDuplicate
                            ? colors.riskMedium
                            : checked
                              ? colors.accent
                              : colors.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={checked ? colors.accent : colors.textMuted}
                      />
                      <View style={styles.previewItemCenter}>
                        <View style={styles.previewItemTop}>
                          <Text
                            style={[styles.previewMerchant, { color: colors.textPrimary }]}
                            numberOfLines={1}
                          >
                            {item.merchant}
                          </Text>
                          {item.isDuplicate ? (
                            <View
                              style={[
                                styles.dupBadge,
                                { backgroundColor: colors.riskMedium },
                              ]}
                            >
                              <Text style={styles.dupBadgeText}>Duplicado</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[styles.previewMeta, { color: colors.textSecondary }]}>
                          {formatSpanishDate(item.date)}
                          {item.suggestedCategory ? ` • ${item.suggestedCategory}` : ''}
                        </Text>
                      </View>

                      <Text style={[styles.previewAmount, { color: colors.textPrimary }]}>
                        {formatCurrency(item.amount, item.currency)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => void handleConfirmStatementImport()}
                disabled={isBatchSaving || selectedItems.length === 0}
                style={[
                  styles.confirmCta,
                  {
                    backgroundColor: colors.riskLow,
                    opacity: isBatchSaving || selectedItems.length === 0 ? 0.55 : 1,
                  },
                ]}
              >
                {isBatchSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.confirmCtaText}>
                      Importar {selectedItems.length}{' '}
                      {selectedItems.length === 1 ? 'movimiento' : 'movimientos'}
                    </Text>
                  </>
                )}
              </Pressable>
            </SurfaceCard>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  topSpacer: {
    width: 38,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  samplePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  samplePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  multilineInput: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    minHeight: 96,
    fontSize: 14,
    lineHeight: 20,
  },
  codeInput: {
    fontSize: 12,
    minHeight: 112,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.md,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '800',
  },
  metaBadgesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  metaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  metaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  draftRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  currChip: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  currChipText: {
    fontSize: 16,
    fontWeight: '800',
  },
  draftInput: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '600',
  },
  draftAmountInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
  },
  infoStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoStripText: {
    fontSize: 12,
    fontWeight: '600',
  },
  microLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  horizontalPills: {
    gap: 8,
  },
  choicePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  choicePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  confirmCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radii.md,
    marginTop: 4,
  },
  confirmCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  countersRow: {
    flexDirection: 'row',
    gap: 8,
  },
  counterBox: {
    flex: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  counterNum: {
    fontSize: 20,
    fontWeight: '800',
  },
  counterLbl: {
    fontSize: 11,
    fontWeight: '700',
  },
  counterSmallAmt: {
    fontSize: 11,
    fontWeight: '700',
  },
  previewList: {
    gap: 8,
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  previewItemCenter: {
    flex: 1,
    gap: 2,
  },
  previewItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewMerchant: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  dupBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  dupBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  previewMeta: {
    fontSize: 11,
  },
  previewAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
});
