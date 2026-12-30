import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyDataChanged } from '@/lib/bus';
import { getSupabase, loadSession } from '@/lib/supabase';
import { newId } from '@/lib/storage';

export type DietStatus = 'given' | 'wait' | null;

export type DietItem = {
  id: string;
  categoryId: string;
  name: string;
  icon: string;
  custom?: boolean;
  status: DietStatus;
};

export type DietCategory = {
  id: string;
  name: string;
  icon: string;
};

/** Posiłki dodane przez rodzica przy zapisywaniu „Dodaj posiłek”. */
export const OWN_MEALS_CATEGORY_ID = 'own-meals';

export const DIET_CATEGORIES: DietCategory[] = [
  { id: OWN_MEALS_CATEGORY_ID, name: 'Własne posiłki', icon: '🍲' },
  { id: 'vegetables', name: 'Warzywa', icon: '🥕' },
  { id: 'fruits', name: 'Owoce', icon: '🍎' },
  { id: 'grains', name: 'Zboża i kasze', icon: '🍚' },
  { id: 'protein', name: 'Białko', icon: '🥚' },
  { id: 'bread', name: 'Pieczywo i kanapki', icon: '🍞' },
  { id: 'other', name: 'Inne', icon: '🌟' },
];

const PRESET_PRODUCTS: Omit<DietItem, 'status'>[] = [
  // warzywa
  { id: 'diet-marchew', categoryId: 'vegetables', name: 'Marchew', icon: '🥕' },
  { id: 'diet-brokol', categoryId: 'vegetables', name: 'Brokuł', icon: '🥦' },
  { id: 'diet-ziemniak', categoryId: 'vegetables', name: 'Ziemniak', icon: '🥔' },
  { id: 'diet-batat', categoryId: 'vegetables', name: 'Batat', icon: '🍠' },
  { id: 'diet-dynia', categoryId: 'vegetables', name: 'Dynia', icon: '🎃' },
  { id: 'diet-ogorek', categoryId: 'vegetables', name: 'Ogórek', icon: '🥒' },
  { id: 'diet-cukinia', categoryId: 'vegetables', name: 'Cukinia', icon: '🥒' },
  { id: 'diet-pomidor', categoryId: 'vegetables', name: 'Pomidor', icon: '🍅' },
  { id: 'diet-papryka', categoryId: 'vegetables', name: 'Papryka', icon: '🫑' },
  { id: 'diet-kalafior', categoryId: 'vegetables', name: 'Kalafior', icon: '🥦' },
  { id: 'diet-awokado', categoryId: 'vegetables', name: 'Awokado', icon: '🥑' },
  { id: 'diet-groszek', categoryId: 'vegetables', name: 'Groszek', icon: '🫛' },
  { id: 'diet-kukurydza', categoryId: 'vegetables', name: 'Kukurydza', icon: '🌽' },
  // owoce
  { id: 'diet-banana', categoryId: 'fruits', name: 'Banan', icon: '🍌' },
  { id: 'diet-jablko', categoryId: 'fruits', name: 'Jabłko', icon: '🍎' },
  { id: 'diet-gruszka', categoryId: 'fruits', name: 'Gruszka', icon: '🍐' },
  { id: 'diet-brzoskwinia', categoryId: 'fruits', name: 'Brzoskwinia', icon: '🍑' },
  { id: 'diet-sliwka', categoryId: 'fruits', name: 'Śliwka', icon: '🍑' },
  { id: 'diet-morela', categoryId: 'fruits', name: 'Morela', icon: '🍑' },
  { id: 'diet-truskawka', categoryId: 'fruits', name: 'Truskawka', icon: '🍓' },
  { id: 'diet-malina', categoryId: 'fruits', name: 'Malina', icon: '🍓' },
  { id: 'diet-borowka', categoryId: 'fruits', name: 'Borówka', icon: '🫐' },
  { id: 'diet-mango', categoryId: 'fruits', name: 'Mango', icon: '🥭' },
  // zboża i kasze
  { id: 'diet-ryz', categoryId: 'grains', name: 'Ryż', icon: '🍚' },
  { id: 'diet-kasza-jaglana', categoryId: 'grains', name: 'Kasza jaglana', icon: '🥣' },
  { id: 'diet-kasza-gryczana', categoryId: 'grains', name: 'Kasza gryczana', icon: '🥣' },
  { id: 'diet-owsianka', categoryId: 'grains', name: 'Owsianka', icon: '🥣' },
  { id: 'diet-platki', categoryId: 'grains', name: 'Płatki owsiane', icon: '🌾' },
  { id: 'diet-makaron', categoryId: 'grains', name: 'Makaron', icon: '🍝' },
  // białko
  { id: 'diet-jajko', categoryId: 'protein', name: 'Jajko', icon: '🥚' },
  { id: 'diet-losos', categoryId: 'protein', name: 'Łosoś', icon: '🐟' },
  { id: 'diet-dorsz', categoryId: 'protein', name: 'Dorsz', icon: '🐟' },
  { id: 'diet-kurczak', categoryId: 'protein', name: 'Kurczak', icon: '🍗' },
  { id: 'diet-wolowina', categoryId: 'protein', name: 'Wołowina', icon: '🥩' },
  { id: 'diet-indyk', categoryId: 'protein', name: 'Indyk', icon: '🍗' },
  { id: 'diet-ciecierzyca', categoryId: 'protein', name: 'Ciecierzyca', icon: '🫘' },
  { id: 'diet-soczewica', categoryId: 'protein', name: 'Soczewica', icon: '🫘' },
  { id: 'diet-tofu', categoryId: 'protein', name: 'Tofu', icon: '🥢' },
  // pieczywo
  { id: 'diet-chleb', categoryId: 'bread', name: 'Chleb', icon: '🍞' },
  { id: 'diet-bulka', categoryId: 'bread', name: 'Bułka', icon: '🥖' },
  { id: 'diet-bagietka', categoryId: 'bread', name: 'Bagietka', icon: '🥖' },
  { id: 'diet-chlebek-chrupki', categoryId: 'bread', name: 'Chlebek chrupki', icon: '🍞' },
  { id: 'diet-serek', categoryId: 'bread', name: 'Serek / twaróg', icon: '🧀' },
  // inne
  { id: 'diet-maslo', categoryId: 'other', name: 'Masło', icon: '🧈' },
  { id: 'diet-oliwa', categoryId: 'other', name: 'Oliwa', icon: '🫒' },
  { id: 'diet-woda', categoryId: 'other', name: 'Woda', icon: '💧' },
  { id: 'diet-herbatka', categoryId: 'other', name: 'Herbatka', icon: '🍵' },
  { id: 'diet-cynamon', categoryId: 'other', name: 'Cynamon', icon: '🟤' },
];

function dietKey(childId: string): string {
  return `babylog_diet_${childId}`;
}

type DietRow = {
  id: string;
  category_id: string;
  name: string;
  icon: string;
  custom: boolean;
  status: DietStatus;
};

function rowToDietItem(row: DietRow): DietItem {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    icon: row.icon,
    custom: row.custom,
    status: row.status ?? null,
  };
}

/**
 * Lista produktów jest w chmurze — dzięki temu status „Dane"
 * przeżywa odinstalowanie aplikacji i jest widoczny dla drugiego
 * rodzica. Lokalny AsyncStorage zostaje tylko jako zapas przy
 * braku sieci.
 */
export async function loadDiet(): Promise<DietItem[]> {
  const session = await loadSession();
  if (!session) {
    return PRESET_PRODUCTS.map((item) => ({ ...item, status: null }));
  }

  try {
    const { data, error } = await getSupabase(session)
      .from('diet_items')
      .select('*')
      .eq('child_id', session.childId)
      // Stała kolejność — bez niej własne produkty przeskakiwały na liście
      // po każdej zmianie statusu.
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    if (error) throw error;

    const rows = (data ?? []) as DietRow[];

    const merged: DietItem[] = PRESET_PRODUCTS.map((preset) => {
      const match = rows.find((item) => item.id === preset.id);
      return { ...preset, status: match?.status ?? null };
    });

    const customs = rows
      .filter((row) => row.custom)
      .map(rowToDietItem);

    const result = merged.concat(customs);
    await persistLocal(session.childId, result);
    return result;
  } catch {
    return readLocal(session.childId);
  }
}

async function readLocal(childId: string): Promise<DietItem[]> {
  try {
    const raw = await AsyncStorage.getItem(dietKey(childId));
    const saved = raw ? (JSON.parse(raw) as DietItem[]) : [];

    const merged = PRESET_PRODUCTS.map((preset) => {
      const match = saved.find((item) => item.id === preset.id);
      return { ...preset, status: match ? match.status : null };
    });

    return merged.concat(saved.filter((item) => item.custom));
  } catch {
    return PRESET_PRODUCTS.map((item) => ({ ...item, status: null }));
  }
}

async function persistLocal(childId: string, items: DietItem[]): Promise<void> {
  const itemsToSave = items
    .filter((item) => item.status !== null || item.custom)
    .map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      name: item.name,
      icon: item.icon,
      custom: item.custom ?? false,
      status: item.status,
    }));

  await AsyncStorage.setItem(dietKey(childId), JSON.stringify(itemsToSave));
}

/**
 * Jedna pozycja może mieć tylko jeden status, więc zapisujemy tylko
 * zmienione pola przez upsert — unikamy nadpisywania nazwy i ikony
 * presetu, której nie znamy w tym miejscu.
 */
async function writeRemote(
  row: { id: string; category_id: string; name: string; icon: string; custom: boolean; status: DietStatus }
): Promise<void> {
  const session = await loadSession();
  if (!session) return;

  const { error } = await getSupabase(session)
    .from('diet_items')
    .upsert(
      {
        id: row.id,
        child_id: session.childId,
        category_id: row.category_id,
        name: row.name,
        icon: row.icon,
        custom: row.custom,
        status: row.status,
      },
      { onConflict: 'id,child_id' }
    );

  if (error) throw error;
}

export async function setDietStatus(id: string, status: DietStatus): Promise<void> {
  const items = await loadDiet();
  const item = items.find((entry) => entry.id === id);
  if (!item) return;

  const nextStatus = item.status === status ? null : status;
  const next = items.map((entry) =>
    entry.id === id ? { ...entry, status: nextStatus } : entry
  );

  await writeRemote({
    id: item.id,
    category_id: item.categoryId,
    name: item.name,
    icon: item.icon,
    custom: item.custom ?? false,
    status: nextStatus,
  });

  const session = await loadSession();
  if (session) await persistLocal(session.childId, next);

  notifyDataChanged();
}

export async function addDietProduct(
  categoryId: string,
  name: string,
  icon: string
): Promise<void> {
  await writeRemote({
    id: newId(),
    category_id: categoryId,
    name: name.trim(),
    icon,
    custom: true,
    status: null,
  });

  notifyDataChanged();
}

/**
 * Zapamiętuje własny posiłek w kategorii „Własne posiłki”, żeby następnym
 * razem był do wyboru z listy. Ten sam posiłek (bez względu na wielkość
 * liter) nie jest dodawany drugi raz.
 */
export async function saveOwnMeal(name: string, icon: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;

  const wanted = trimmed.toLocaleLowerCase('pl-PL');
  const existing = (await loadDiet()).find(
    (item) =>
      item.categoryId === OWN_MEALS_CATEGORY_ID &&
      item.name.trim().toLocaleLowerCase('pl-PL') === wanted
  );

  await writeRemote({
    id: existing?.id ?? newId(),
    category_id: OWN_MEALS_CATEGORY_ID,
    name: existing?.name ?? trimmed,
    icon: existing?.icon ?? icon,
    custom: true,
    status: 'given',
  });

  notifyDataChanged();
}

export async function removeDietProduct(id: string): Promise<void> {
  const session = await loadSession();
  if (!session) return;

  const { error } = await getSupabase(session)
    .from('diet_items')
    .delete()
    .eq('child_id', session.childId)
    .eq('id', id);

  if (error) throw error;

  notifyDataChanged();
}

export async function resetDietStatuses(): Promise<void> {
  const session = await loadSession();
  if (!session) return;

  const { error } = await getSupabase(session)
    .from('diet_items')
    .update({ status: null })
    .eq('child_id', session.childId);

  if (error) throw error;

  const items = await loadDiet();
  await persistLocal(
    session.childId,
    items.map((item) => ({ ...item, status: null }))
  );

  notifyDataChanged();
}