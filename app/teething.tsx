import { BackHeader } from '@/components/back-header';
import { DateField } from '@/components/date-field';
import { TeethChart } from '@/components/teeth-chart';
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
import { useEffect, useMemo, useRef, useState } from 'react';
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

type Role = 'owner' | 'member' | 'observer';

export default function TeethingScreen() {
  const insets = useSafeAreaInsets();
  const recordsData = useLiveData(loadTeeth);
  const records = useMemo(() => recordsData ?? [], [recordsData]);
  const [role, setRole] = useState<Role | null>(null);
  const [selected, setSelected] = useState<Tooth | null>(null);
  const [date, setDate] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const openedAt = useRef(0);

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
    for (const record of records) map.set(record.toothId, record);
    return map;
  }, [records]);

  const erupted = useMemo(
    () => [...records].sort((a, b) => b.date.localeCompare(a.date)),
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
    openedAt.current = Date.now();
    setSelected(tooth);
    setDate(existing ? parseDateKey(existing.date) : new Date());
    setBusy(false);
  };

  const close = () => {
    if (busy) return;
    setSelected(null);
    setDate(null);
  };

  // Arkusz otwiera się pod palcem — ignorujemy stuknięcie w tło tuż po otwarciu.
  const closeFromBackdrop = () => {
    if (Date.now() - openedAt.current < 400) return;
    close();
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

  const selectedRecord = selected ? byTooth.get(selected.id) : undefined;
  const remaining = TEETH.length - records.length;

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

        <View style={styles.summary}>
          <View style={styles.summaryCell}>
            <Text style={styles.summaryValue}>{records.length}</Text>
            <Text style={styles.summaryLabel}>wyszło</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryValue}>{remaining}</Text>
            <Text style={styles.summaryLabel}>zostało</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryValue}>{TEETH.length}</Text>
            <Text style={styles.summaryLabel}>wszystkich</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Jama ustna</Text>
          <Text style={styles.cardHint}>
            Dotknij ząbka, żeby zapisać datę wyjścia
          </Text>

          <TeethChart
            records={records}
            selectedId={selected?.id ?? null}
            onPressTooth={openTooth}
          />

          <View style={styles.legend}>
            <View style={styles.legendPill}>
              <View style={[styles.legendDot, styles.legendDotErupted]} />
              <Text style={styles.legendLabel}>Wyrósł</Text>
            </View>
            <View style={styles.legendPill}>
              <View style={[styles.legendDot, styles.legendDotPending]} />
              <Text style={styles.legendLabel}>Jeszcze nie</Text>
            </View>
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
        <Pressable style={styles.backdrop} onPress={closeFromBackdrop}>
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
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingVertical: 14,
    marginBottom: 14,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Palette.text,
  },
  summaryLabel: {
    fontSize: 11,
    color: Palette.textMuted,
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  summaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: Palette.border,
  },
  card: {
    backgroundColor: Palette.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
    marginBottom: 22,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.text,
  },
  cardHint: {
    fontSize: 12,
    color: Palette.textMuted,
    marginTop: 2,
    marginBottom: 10,
  },
  legend: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  legendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.background,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  legendDot: {
    width: 11,
    height: 11,
    borderRadius: 4,
    borderWidth: 1,
  },
  legendDotErupted: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E9DAC7',
  },
  legendDotPending: {
    backgroundColor: '#E2EAE5',
    borderColor: '#D3DFD8',
  },
  legendLabel: {
    fontSize: 12,
    color: Palette.textSecondary,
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
