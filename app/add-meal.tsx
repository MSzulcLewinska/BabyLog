import KeyboardAwareForm from '@/components/KeyboardAwareForm';
import { BackHeader } from '@/components/back-header';
import { FormField } from '@/components/form-field';
import { MealAmountField } from '@/components/meal-amount-field';
import { PrimaryButton } from '@/components/primary-button';
import { TimeField } from '@/components/time-field';
import { Palette } from '@/constants/theme';
import { useLiveData } from '@/hooks/use-live-data';
import {
  DIET_CATEGORIES,
  loadDiet,
  OWN_MEALS_CATEGORY_ID,
  saveOwnMeal,
  setDietStatus,
  type DietItem,
} from '@/lib/diet';
import { formatLongDate, formatTime, parseDateKey, toDateKey } from '@/lib/dates';
import { addEvent, newId } from '@/lib/storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MEAL_COLOR = '#F59E0B';

const MEAL_ICONS = ['🍽️', '🥣', '🥕', '🍌', '🍞', '🥚', '🥦', '🍎', '⭐'];

function nowDate(): Date {
  return new Date();
}

function isValidTime(value: string): boolean {
  if (!/^\d{1,2}:\d{2}$/.test(value)) return false;
  const [hours, minutes] = value.split(':').map(Number);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export default function AddMealScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  // Z kalendarza przychodzi konkretny dzień; bez niego posiłek jest z dziś.
  const fixedDateKey =
    typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : null;
  const items = useLiveData(loadDiet) ?? [];
  const insets = useSafeAreaInsets();

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [customMode, setCustomMode] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customIcon, setCustomIcon] = useState(MEAL_ICONS[0]);
  const [amount, setAmount] = useState('');
  const [time, setTime] = useState<Date>(nowDate());
  const [saving, setSaving] = useState(false);

  const selectedItems = items.filter((item) => selected[item.id]);
  const customNameTrimmed = customName.trim();

  const toggleItem = (item: DietItem) => {
    setSelected((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
  };

  const save = async () => {
    if (saving) return;

    if (selectedItems.length === 0 && !customNameTrimmed) {
      Alert.alert(
        'Wybierz coś',
        'Zaznacz przynajmniej jeden produkt albo wpisz nazwę własnego posiłku.'
      );
      return;
    }

    if (!isValidTime(formatTime(time))) {
      Alert.alert('Zła godzina', 'Wpisz godzinę w formacie 12:30.');
      return;
    }

    const parts: { title: string; icon: string }[] = selectedItems.map(
      (item) => ({ title: item.name, icon: item.icon })
    );

    if (customNameTrimmed) {
      parts.push({ title: customNameTrimmed, icon: customIcon });
    }

    const amountTrimmed = amount.trim();
    const title = parts.map((part) => part.title).join(', ');

    setSaving(true);
    try {
      await addEvent({
        id: newId(),
        kind: 'meal',
        activityId: 'meal',
        title,
        icon: parts.length === 1 ? parts[0].icon : '🍽️',
        color: MEAL_COLOR,
        time: formatTime(time),
        date: fixedDateKey ?? toDateKey(new Date()),
        amount: amountTrimmed || undefined,
      });
    } catch (error) {
      setSaving(false);
      Alert.alert(
        'Błąd zapisu',
        error instanceof Error && error.message
          ? error.message
          : 'Nie udało się zapisać posiłku.'
      );
      return;
    }

    // Własny posiłek zostaje w „Własnych posiłkach”, żeby następnym razem
    // był do wyboru. Sam wpis już jest zapisany — o błędzie tylko mówimy.
    let ownMealSaved = true;
    if (customNameTrimmed) {
      try {
        await saveOwnMeal(customNameTrimmed, customIcon);
      } catch {
        ownMealSaved = false;
      }
    }

    // Zaznaczone produkty dostają status „Dane”, żeby lista BLW się
    // zgadzała. `setDietStatus` przełącza status, więc pomijamy te, które
    // już są „Dane” — inaczej dodanie posiłku kasowało im ten status.
    // To dodatek do posiłku: jego błąd nie może zgubić potwierdzenia.
    try {
      await Promise.all(
        selectedItems
          .filter((item) => item.status !== 'given')
          .map((item) => setDietStatus(item.id, 'given'))
      );
    } catch {
      // status BLW odświeży się przy następnej zmianie listy
    }

    setSaving(false);
    Alert.alert(
      'Zapisano posiłek',
      ownMealSaved
        ? `Dodano: ${title}.`
        : `Dodano: ${title}. Nie udało się dopisać „${customNameTrimmed}” do Własnych posiłków — sprawdź internet i spróbuj przy następnym posiłku.`,
      [{ text: 'OK', onPress: () => router.back() }]
    );
  };

  return (
    <View style={styles.screen}>
      <BackHeader title="Dodaj posiłek" />
      <KeyboardAwareForm
        extraScrollHeight={80}
        contentContainerStyle={[
          styles.content,
          {
            // Przycisk „ZAPISZ POSIŁEK" nie może chować się pod paskiem
            // gestowym Samsunga.
            paddingBottom: 32 + Math.max(insets.bottom, 14),
          },
        ]}
      >
        <View style={styles.introCard}>
          <Text style={styles.introText}>
            Zaznacz, co dziecko zjadło. Posiłek pojawi się w dzienniku tego
            dnia, a produkty dostaną status „Dane”.
          </Text>
          {fixedDateKey && fixedDateKey !== toDateKey(new Date()) ? (
            <Text style={[styles.introText, styles.introDate]}>
              📅 {formatLongDate(parseDateKey(fixedDateKey))}
            </Text>
          ) : null}
        </View>

        {DIET_CATEGORIES.map((category) => {
          const isOwnMeals = category.id === OWN_MEALS_CATEGORY_ID;
          const inCategory = items.filter(
            (item) => item.categoryId === category.id
          );
          if (inCategory.length === 0 && !isOwnMeals) return null;

          return (
            <View key={category.id} style={styles.section}>
              <Text style={styles.sectionTitle}>
                {category.icon} {category.name}
              </Text>
              {inCategory.length > 0 ? (
                <View style={styles.grid}>
                  {inCategory.map((item) => (
                    <ProductTile
                      key={item.id}
                      item={item}
                      selected={Boolean(selected[item.id])}
                      onPress={() => toggleItem(item)}
                    />
                  ))}
                </View>
              ) : null}

              {isOwnMeals && !customMode ? (
                <Pressable
                  style={styles.addOwn}
                  onPress={() => setCustomMode(true)}
                >
                  <Text style={styles.addOwnText}>＋ Dodaj własny posiłek</Text>
                </Pressable>
              ) : null}

              {isOwnMeals && customMode ? (
                <View>
                  <FormField
                    label="Nazwa posiłku"
                    value={customName}
                    onChangeText={setCustomName}
                    placeholder="np. Kasza z masłem"
                  />
                  <View style={styles.iconRow}>
                    {MEAL_ICONS.map((icon) => (
                      <Pressable
                        key={icon}
                        style={[
                          styles.iconChoice,
                          customIcon === icon && styles.iconChoiceSelected,
                        ]}
                        onPress={() => setCustomIcon(icon)}
                      >
                        <Text style={styles.iconChoiceText}>{icon}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.ownHint}>
                    Po zapisaniu posiłek zostanie tutaj i następnym razem
                    wystarczy go zaznaczyć. Usuniesz go w „Dieta (BLW)”.
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}

        <Text style={styles.sectionTitle}>🍚 Ile zjadło (opcjonalnie)</Text>
        <MealAmountField value={amount} onChange={setAmount} />

        <TimeField value={time} onChange={setTime} />

        <View style={styles.actions}>
          <PrimaryButton
            label={saving ? 'Zapisywanie...' : 'ZAPISZ POSIŁEK'}
            onPress={() => void save()}
          />
        </View>
      </KeyboardAwareForm>
    </View>
  );
}

/**
 * Ikona i nazwa są osobnymi tekstami, a kafelek ma z góry znaną szerokość.
 * Wcześniej „🥕 Marchew” było jednym tekstem w chipie dopasowanym do treści:
 * gdy Android zmierzył go odrobinę za wąsko, nazwa przeskakiwała do drugiej
 * linii, której nie było widać — zostawał sam obrazek.
 */
function ProductTile({
  item,
  selected,
  onPress,
}: {
  item: DietItem;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tile, selected && styles.tileOn]}
      accessibilityRole="checkbox"
      accessibilityLabel={item.name}
      accessibilityState={{ checked: selected }}
    >
      <Text style={styles.tileIcon}>{item.icon}</Text>
      <Text style={[styles.tileName, selected && styles.tileNameOn]}>
        {item.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 32,
  },
  introCard: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 14,
    marginTop: 12,
    marginBottom: 18,
  },
  introText: {
    fontSize: 14,
    lineHeight: 20,
    color: Palette.textSecondary,
  },
  introDate: {
    marginTop: 6,
    fontWeight: '700',
    color: Palette.text,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    maxWidth: '32%',
    minHeight: 84,
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: Palette.card,
    borderWidth: 1.5,
    borderColor: Palette.border,
  },
  tileOn: {
    backgroundColor: Palette.greenSoft,
    borderColor: Palette.green,
  },
  tileIcon: {
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
    marginBottom: 4,
  },
  tileName: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
    textAlign: 'center',
    color: Palette.text,
  },
  tileNameOn: {
    fontWeight: '700',
    color: Palette.greenDark,
  },
  addOwn: {
    marginTop: 8,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Palette.green,
  },
  addOwnText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    color: Palette.greenDark,
  },
  ownHint: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.textSecondary,
  },
  iconRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  iconChoice: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Palette.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.border,
  },
  iconChoiceSelected: {
    borderColor: Palette.green,
    backgroundColor: Palette.greenSoft,
  },
  iconChoiceText: {
    fontSize: 22,
  },
  actions: {
    marginTop: 24,
  },
});
