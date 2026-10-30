import { BackHeader } from '@/components/back-header';
import { DateField } from '@/components/date-field';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import { formatLongDate, parseDateKey, toDateKey } from '@/lib/dates';
import {
  loadTeeth,
  removeToothEruption,
  setToothEruption,
  TEETH,
  type Tooth,
  type ToothRecord,
} from '@/lib/teeth';
import { currentUserRole } from '@/lib/storage';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MOUTH_PADDING = 10;
const MOUTH_HEIGHT = 220;
const ARCH_CURVE = 26;
const UPPER_TOP = 18;
const LOWER_BOTTOM = 18;
const FALLBACK_WIDTH = 320;

const WIDTH_RATIO: Record<Tooth['kind'], number> = {
  incisor: 0.9,
  canine: 0.82,
  molar: 1.06,
};

const HEIGHT_RATIO: Record<Tooth['kind'], number> = {
  incisor: 1,
  canine: 1.22,
  molar: 1.05,
};

type Role = 'owner' | 'member' | 'observer';

export default function TeethingScreen() {
  const insets = useSafeAreaInsets();
  const recordsData = useLiveData(loadTeeth);
  const records = useMemo(() => recordsData ?? [], [recordsData]);
  const [role, setRole] = useState<Role | null>(null);
  const [mouthWidth, setMouthWidth] = useState(0);
  const [selected, setSelected] = useState<Tooth | null>(null);
  const [date, setDate] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void currentUserRole().then((value) => {
      if (active) setRole(value);
    });
    return () => {
      active = false;
    };
  }, []);

  const isObserver = role === 'observer';

  const byTooth = useMemo(() => {
    const map = new Map<string, ToothRecord>();
    for (const record of records) {
      map.set(record.toothId, record);
    }
    return map;
  }, [records]);

  const erupted = useMemo(
    () =>
      [...records].sort((a, b) => b.date.localeCompare(a.date)),
    [records]
  );

  const toothById = useMemo(
    () => new Map(TEETH.map((tooth) => [tooth.id, tooth])),
    []
  );

  const openTooth = (tooth: Tooth) => {
    if (isObserver) {
      Alert.alert(
        'Tylko podgląd',
        'Obserwator nie może zmieniać ząbkowania. Poproś właściciela lub opiekuna.'
      );
      return;
    }

    const existing = byTooth.get(tooth.id);
    setSelected(tooth);
    setDate(existing ? parseDateKey(existing.date) : new Date());
    setBusy(false);
  };

  const close = () => {
    if (busy) return;
    setSelected(null);
    setDate(null);
  };

  const save = async () => {
    if (!selected) return;
    if (!date) {
      Alert.alert('Wybierz datę', 'Podaj datę wyjścia ząbka.');
      return;
    }

    setBusy(true);
    try {
      await setToothEruption(selected.id, toDateKey(date));
      setSelected(null);
      setDate(null);
    } catch {
      Alert.alert('Nie udało się zapisać', 'Spróbuj ponownie za chwilę.');
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!selected) return;
    const tooth = selected;

    Alert.alert(
      'Usunąć wpis?',
      `Usunąć datę wyjścia ząbka „${tooth.label}”?`,
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Usuń',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            void removeToothEruption(tooth.id)
              .then(() => {
                setSelected(null);
                setDate(null);
              })
              .catch(() => {
                Alert.alert(
                  'Nie udało się usunąć',
                  'Spróbuj ponownie za chwilę.'
                );
              })
              .finally(() => setBusy(false));
          },
        },
      ]
    );
  };

  const width = mouthWidth > 0 ? mouthWidth : FALLBACK_WIDTH;
  const cell = (width - MOUTH_PADDING * 2) / 10;
  const baseWidth = Math.max(14, Math.min(cell * 0.8, 32));
  const baseHeight = baseWidth * 1.2;
  const selectedRecord = selected ? byTooth.get(selected.id) : undefined;

  return (
    <View style={styles.screen}>
      <BackHeader title="Ząbkowanie" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {isObserver && (
          <View style={styles.observerBanner}>
            <Text style={styles.observerBannerText}>
              👀 Masz podgląd. Ząbkowanie może zmieniać właściciel lub
              opiekun.
            </Text>
          </View>
        )}

        <Text style={styles.hint}>
          Dotknij ząbka, żeby zapisać datę jego wyjścia. Białe ząbki już
          wyszły, wyszarzone jeszcze nie.
        </Text>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Ząbki mleczne</Text>
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {records.length} / {TEETH.length}
              </Text>
            </View>
          </View>

          <View style={styles.mouth}>
            <View
              style={styles.teethLayer}
              onLayout={(event) => {
                const next = event.nativeEvent.layout.width;
                if (next > 0 && Math.abs(next - mouthWidth) > 0.5) {
                  setMouthWidth(next);
                }
              }}
            >
              <View style={styles.cavity} />
              <View style={styles.tongue} />

              {TEETH.map((tooth) => {
                const record = byTooth.get(tooth.id);
                const isSelected = selected?.id === tooth.id;
                const t = (tooth.slot - 4.5) / 4.5;
                const curve = ARCH_CURVE * (1 - t * t);
                const toothWidth = baseWidth * WIDTH_RATIO[tooth.kind];
                const toothHeight = baseHeight * HEIGHT_RATIO[tooth.kind];
                const left =
                  MOUTH_PADDING +
                  cell * (tooth.slot + 0.5) -
                  toothWidth / 2;
                const top =
                  tooth.jaw === 'upper'
                    ? UPPER_TOP + curve
                    : MOUTH_HEIGHT - LOWER_BOTTOM - curve - toothHeight;

                return (
                  <Pressable
                    key={tooth.id}
                    onPress={() => openTooth(tooth)}
                    accessibilityRole="button"
                    accessibilityLabel={`${tooth.label}${
                      record ? `, wyrósł ${record.date}` : ', jeszcze nie wyrósł'
                    }`}
                    style={[
                      styles.tooth,
                      {
                        left,
                        top,
                        width: toothWidth,
                        height: toothHeight,
                        borderRadius: toothWidth * 0.46,
                        transform: [{ rotate: `${t * 14}deg` }],
                      },
                      record ? styles.toothErupted : styles.toothPending,
                      isSelected && styles.toothSelected,
                    ]}
                  >
                    {record ? <View style={styles.toothShine} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotErupted]} />
              <Text style={styles.legendLabel}>Wyrósł</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotPending]} />
              <Text style={styles.legendLabel}>Jeszcze nie</Text>
            </View>
            <Text style={styles.legendCount}>
              {TEETH.length - records.length} zostało
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Wyszły ząbki</Text>

        {erupted.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>🦷</Text>
            <Text style={styles.emptyTitle}>Jeszcze żadnego ząbka</Text>
            <Text style={styles.emptyText}>
              Gdy pojawi się pierwszy ząbek, dotknij go na obrazku i zapisz
              datę.
            </Text>
          </View>
        ) : (
          <View style={styles.listCard}>
            {erupted.map((record, index) => {
              const tooth = toothById.get(record.toothId);
              return (
                <Pressable
                  key={record.toothId}
                  style={[
                    styles.row,
                    index === erupted.length - 1 && styles.lastRow,
                  ]}
                  onPress={() => {
                    if (tooth) openTooth(tooth);
                  }}
                >
                  <View style={styles.rowIcon}>
                    <Text style={styles.rowIconText}>🦷</Text>
                  </View>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowName}>
                      {tooth?.label ?? record.toothId}
                    </Text>
                    <Text style={styles.rowDate}>
                      {formatLongDate(parseDateKey(record.date))}
                    </Text>
                  </View>
                  <Text style={styles.rowNumber}>{record.toothId}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={close}
      >
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{selected?.label ?? 'Ząbek'}</Text>
            <Text style={styles.sheetSub}>
              {selectedRecord
                ? `Wyrósł ${formatLongDate(parseDateKey(selectedRecord.date))}`
                : 'Jeszcze nie wyrósł — wybierz datę wyjścia.'}
            </Text>

            <DateField
              label="Data wyjścia ząbka"
              value={date}
              onChange={setDate}
              maximumDate={new Date()}
              minimumDate={new Date(2015, 0, 1)}
            />

            <View style={styles.sheetButtons}>
              <Pressable
                style={[styles.sheetButton, styles.sheetCancel]}
                onPress={close}
                disabled={busy}
              >
                <Text style={styles.sheetCancelText}>Anuluj</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.sheetButton,
                  styles.sheetSave,
                  busy && styles.sheetButtonDisabled,
                ]}
                onPress={() => void save()}
                disabled={busy}
              >
                <Text style={styles.sheetSaveText}>
                  {busy ? 'Zapisywanie…' : 'Zapisz'}
                </Text>
              </Pressable>
            </View>

            {selectedRecord ? (
              <Pressable
                style={styles.removeButton}
                onPress={remove}
                disabled={busy}
              >
                <Text style={styles.removeButtonText}>Usuń wpis</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  content: {
    paddingHorizontal: 18,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: Palette.textSecondary,
    marginTop: 4,
    marginBottom: 14,
  },
  observerBanner: {
    backgroundColor: '#FFF4E5',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F59E0B',
    padding: 14,
    marginBottom: 14,
  },
  observerBannerText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: '#B45309',
  },
  card: {
    backgroundColor: Palette.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
    marginBottom: 22,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
  },
  counter: {
    backgroundColor: Palette.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.greenDark,
  },
  mouth: {
    backgroundColor: '#3B2A23',
    borderRadius: 26,
    padding: 6,
    overflow: 'hidden',
  },
  teethLayer: {
    height: MOUTH_HEIGHT,
    width: '100%',
  },
  cavity: {
    position: 'absolute',
    left: '6%',
    right: '6%',
    top: 62,
    bottom: 62,
    borderRadius: 999,
    backgroundColor: '#241713',
  },
  tongue: {
    position: 'absolute',
    alignSelf: 'center',
    left: '24%',
    right: '24%',
    top: 104,
    height: 46,
    borderRadius: 999,
    backgroundColor: '#7C4A4A',
    opacity: 0.55,
  },
  tooth: {
    position: 'absolute',
    borderWidth: 1,
    justifyContent: 'flex-start',
    alignItems: 'center',
    overflow: 'hidden',
  },
  toothErupted: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D9CCC0',
  },
  toothPending: {
    backgroundColor: '#6B5D56',
    borderColor: '#453630',
    opacity: 0.9,
  },
  toothSelected: {
    borderColor: Palette.green,
    borderWidth: 2,
  },
  toothShine: {
    marginTop: 3,
    width: '46%',
    height: '24%',
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(210,200,190,0.7)',
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: 4,
    borderWidth: 1,
  },
  legendDotErupted: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D9CCC0',
  },
  legendDotPending: {
    backgroundColor: '#6B5D56',
    borderColor: '#453630',
  },
  legendLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
  },
  legendCount: {
    marginLeft: 'auto',
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textMuted,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 8,
  },
  emptyCard: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 22,
    alignItems: 'center',
  },
  emptyIcon: {
    fontSize: 30,
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: Palette.textSecondary,
    textAlign: 'center',
  },
  listCard: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: Palette.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconText: {
    fontSize: 16,
  },
  rowInfo: {
    flex: 1,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.text,
  },
  rowDate: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  rowNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: Palette.textMuted,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Palette.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: Palette.border,
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: Palette.text,
  },
  sheetSub: {
    fontSize: 13,
    lineHeight: 19,
    color: Palette.textSecondary,
    marginTop: 4,
    marginBottom: 4,
  },
  sheetButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  sheetButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCancel: {
    backgroundColor: Palette.background,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  sheetCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  sheetSave: {
    backgroundColor: Palette.green,
  },
  sheetButtonDisabled: {
    opacity: 0.6,
  },
  sheetSaveText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  removeButton: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 10,
  },
  removeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.danger,
  },
});
