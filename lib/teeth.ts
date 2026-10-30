import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyDataChanged } from '@/lib/bus';
import { getSupabase, isSupabaseConfigured, loadSession } from '@/lib/supabase';

export type ToothJaw = 'upper' | 'lower';
export type ToothKind = 'incisor' | 'canine' | 'molar';

export type Tooth = {
  /** Numer zęba w zapisie FDI (np. 51). */
  id: string;
  /** Pełna nazwa po polsku — używana na liście. */
  label: string;
  jaw: ToothJaw;
  kind: ToothKind;
  /** Pozycja na łuku od lewej do prawej strony ekranu (0–9). */
  slot: number;
};

export type ToothRecord = {
  toothId: string;
  /** Data wyjścia ząbka w formacie YYYY-MM-DD. */
  date: string;
};

/*
 * 20 zębów mlecznych (FDI). Kolejność `slot` odpowiada temu, jak
 * jama ustna wygląda na ekranie: patrzymy na dziecko, więc jego
 * prawa strona jest po naszej lewej.
 */
export const TEETH: Tooth[] = [
  { id: '55', label: 'Górna prawa piątka', jaw: 'upper', kind: 'molar', slot: 0 },
  { id: '54', label: 'Górna prawa czwórka', jaw: 'upper', kind: 'molar', slot: 1 },
  { id: '53', label: 'Górna prawa trójka (kieł)', jaw: 'upper', kind: 'canine', slot: 2 },
  { id: '52', label: 'Górna prawa dwójka', jaw: 'upper', kind: 'incisor', slot: 3 },
  { id: '51', label: 'Górna prawa jedynka', jaw: 'upper', kind: 'incisor', slot: 4 },
  { id: '61', label: 'Górna lewa jedynka', jaw: 'upper', kind: 'incisor', slot: 5 },
  { id: '62', label: 'Górna lewa dwójka', jaw: 'upper', kind: 'incisor', slot: 6 },
  { id: '63', label: 'Górna lewa trójka (kieł)', jaw: 'upper', kind: 'canine', slot: 7 },
  { id: '64', label: 'Górna lewa czwórka', jaw: 'upper', kind: 'molar', slot: 8 },
  { id: '65', label: 'Górna lewa piątka', jaw: 'upper', kind: 'molar', slot: 9 },

  { id: '85', label: 'Dolna prawa piątka', jaw: 'lower', kind: 'molar', slot: 0 },
  { id: '84', label: 'Dolna prawa czwórka', jaw: 'lower', kind: 'molar', slot: 1 },
  { id: '83', label: 'Dolna prawa trójka (kieł)', jaw: 'lower', kind: 'canine', slot: 2 },
  { id: '82', label: 'Dolna prawa dwójka', jaw: 'lower', kind: 'incisor', slot: 3 },
  { id: '81', label: 'Dolna prawa jedynka', jaw: 'lower', kind: 'incisor', slot: 4 },
  { id: '71', label: 'Dolna lewa jedynka', jaw: 'lower', kind: 'incisor', slot: 5 },
  { id: '72', label: 'Dolna lewa dwójka', jaw: 'lower', kind: 'incisor', slot: 6 },
  { id: '73', label: 'Dolna lewa trójka (kieł)', jaw: 'lower', kind: 'canine', slot: 7 },
  { id: '74', label: 'Dolna lewa czwórka', jaw: 'lower', kind: 'molar', slot: 8 },
  { id: '75', label: 'Dolna lewa piątka', jaw: 'lower', kind: 'molar', slot: 9 },
];

const TOOTH_ORDER = new Map(TEETH.map((tooth, index) => [tooth.id, index]));

function teethKey(childId: string): string {
  return `babylog_teeth_${childId}`;
}

function sortRecords(records: ToothRecord[]): ToothRecord[] {
  return [...records].sort(
    (a, b) =>
      (TOOTH_ORDER.get(a.toothId) ?? 99) - (TOOTH_ORDER.get(b.toothId) ?? 99)
  );
}

async function readLocal(childId: string): Promise<ToothRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(teethKey(childId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ToothRecord[];
    if (!Array.isArray(parsed)) return [];
    return sortRecords(
      parsed.filter(
        (entry) =>
          typeof entry?.toothId === 'string' && typeof entry?.date === 'string'
      )
    );
  } catch {
    return [];
  }
}

async function writeLocal(
  childId: string,
  records: ToothRecord[]
): Promise<void> {
  await AsyncStorage.setItem(teethKey(childId), JSON.stringify(records));
}

/**
 * Ząbkowanie trzymamy w chmurze, żeby oboje rodziców widziało te same
 * daty po zmianie telefonu. AsyncStorage zostaje jako zapas offline.
 */
export async function loadTeeth(): Promise<ToothRecord[]> {
  const session = await loadSession();
  if (!session || !isSupabaseConfigured()) {
    return session ? readLocal(session.childId) : [];
  }

  try {
    const { data, error } = await getSupabase(session)
      .from('teeth')
      .select('tooth_id, erupted_at')
      .eq('child_id', session.childId);

    if (error) throw error;

    const rows = (data ?? []) as { tooth_id: string; erupted_at: string }[];
    const records = sortRecords(
      rows.map((row) => ({
        toothId: row.tooth_id,
        date: row.erupted_at.slice(0, 10),
      }))
    );

    await writeLocal(session.childId, records);
    return records;
  } catch {
    return readLocal(session.childId);
  }
}

export async function setToothEruption(
  toothId: string,
  date: string
): Promise<void> {
  const session = await loadSession();
  if (!session) return;

  const current = await loadTeeth();
  const next = sortRecords([
    ...current.filter((entry) => entry.toothId !== toothId),
    { toothId, date },
  ]);

  // Najpierw cache — lista reaguje natychmiast, nawet bez sieci.
  await writeLocal(session.childId, next);

  if (isSupabaseConfigured()) {
    const { error } = await getSupabase(session).from('teeth').upsert(
      {
        child_id: session.childId,
        tooth_id: toothId,
        erupted_at: date,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'child_id,tooth_id' }
    );

    if (error) {
      // Zostawiamy wpis lokalnie; przy następnym odczycie spróbujemy
      // ponownie zsynchronizować się z chmurą.
      notifyDataChanged();
      return;
    }
  }

  notifyDataChanged();
}

export async function removeToothEruption(toothId: string): Promise<void> {
  const session = await loadSession();
  if (!session) return;

  const current = await loadTeeth();
  await writeLocal(
    session.childId,
    current.filter((entry) => entry.toothId !== toothId)
  );

  if (isSupabaseConfigured()) {
    const { error } = await getSupabase(session)
      .from('teeth')
      .delete()
      .eq('child_id', session.childId)
      .eq('tooth_id', toothId);

    if (error) {
      notifyDataChanged();
      return;
    }
  }

  notifyDataChanged();
}
