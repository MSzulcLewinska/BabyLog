import { addDays, parseDateKey, toDateKey } from '@/lib/dates';
import type { LogEvent } from '@/lib/types';

/**
 * Sen: odczyt wpisów i przewidywanie następnego snu.
 *
 * Moduł nie zna ekranu ani bazy — dostaje wpisy i „teraz”, zwraca plan dnia.
 * Dzięki temu sprawdza go `npm run test:sleep`.
 *
 * Jak się uczy:
 *  1. Na start bierze typowe wartości dla wieku dziecka.
 *  2. Z ostatnich 3 tygodni zbiera czasy czuwania, długości drzemek, liczbę
 *     drzemek, godzinę pobudki i zasypiania na noc. Nowsze dni liczą się
 *     bardziej, a pojedynczy nietypowy dzień nie psuje wyniku (mediana).
 *  3. Miesza jedno z drugim: im więcej zapisanych dni, tym mniej znaczą
 *     wartości dla wieku.
 */

export const SLEEP_ACTIVITY_ID = 'sleep';
export const WAKE_UP_ACTIVITY_ID = 'wake-up';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY_MINUTES = 24 * 60;

/** Trwający sen dłuższy niż tyle to raczej zapomniany przycisk „Koniec”. */
const MAX_OPEN_SLEEP = 16 * HOUR;
/** Tak daleko wstecz algorytm patrzy na wpisy. */
const LEARNING_DAYS = 21;
/** Po tylu dniach waga wpisu spada o połowę. */
const HALF_LIFE_DAYS = 6;
/** Ile „dni” warta jest norma wieku przy mieszaniu z wpisami. */
const PRIOR_WEIGHT = 2;
/** Krótszy sen w dzień nie daje odpoczynku — czuwanie liczy się dalej. */
const MIN_NAP_MINUTES = 10;
/** Najdłuższa „dosypiana” drzemka, gdy zwykła już się nie zmieści. */
const CATNAP_MINUTES = 45;
/** Po tylu dniach z wpisami rytm uznajemy za dobrze poznany. */
export const FULL_CONFIDENCE_DAYS = 14;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{1,2}:\d{2}$/;

export type SleepKind = 'nap' | 'night';

export type WakeUp = {
  event: LogEvent;
  start: number;
  /** `null` — dziecko nadal nie śpi. */
  end: number | null;
};

export type Sleep = {
  event: LogEvent;
  kind: SleepKind;
  start: number;
  /** `null` — sen trwa. */
  end: number | null;
  wakeUps: WakeUp[];
};

export type Night = {
  start: number;
  end: number | null;
  segments: Sleep[];
};

export type Rhythm = {
  /** Czuwanie w minutach: przed pierwszą drzemką, między drzemkami, przed nocą. */
  windows: { first: number; middle: number; last: number };
  /** Długość drzemki w minutach. */
  napMinutes: number;
  napsPerDay: number;
  /** Minuty od północy. */
  morningWake: number;
  /** Minuty od północy; po północy powyżej 1440. */
  bedtime: number;
  /** Ile różnych dni dało coś do nauki. */
  daysLearned: number;
  /** 0–1: jak dobrze poznany jest rytm. */
  confidence: number;
  ageMonths: number | null;
};

export type PlannedSleep = {
  kind: SleepKind;
  start: number;
  end: number;
};

export type SleepPlan = {
  /**
   * asleep — śpi; waking — sen trwa, ale jest zaznaczone przebudzenie;
   * awake — czuwa; unknown — brak świeżych wpisów, nie ma z czego liczyć.
   */
  state: 'asleep' | 'waking' | 'awake' | 'unknown';
  /** Od kiedy trwa obecny stan. */
  since: number | null;
  current: Sleep | null;
  currentWakeUp: WakeUp | null;
  /** Przewidywany koniec trwającego snu. */
  expectedEnd: number | null;
  /** Czuwanie w środku nocy (sen nocny przerwany). */
  nightWaking: boolean;
  /** Następny przewidywany sen. */
  next: PlannedSleep | null;
  upcoming: PlannedSleep[];
  /** Poranna pobudka tego dnia. */
  dayStart: number;
  dayStartKnown: boolean;
  /** Rozpoczęcie snu nocnego tego dnia (przewidywane albo faktyczne). */
  bedtime: number;
  /** Drzemki z tego dnia, także trwająca. */
  naps: Sleep[];
  /** Ostatnia albo trwająca noc. */
  lastNight: Night | null;
  rhythm: Rhythm;
};

// ---------- Normy wieku ----------

type AgeNorm = {
  /** Do ilu miesięcy (włącznie) obowiązuje wiersz. */
  untilMonths: number;
  /** Czas czuwania w minutach. */
  wake: [number, number];
  naps: number;
  napMinutes: number;
  bedtime: number;
};

// Czasy czuwania do 12. miesiąca: Cleveland Clinic, „Wake windows by age”.
// Liczba drzemek i starsze dzieci: typowe zakresy z poradników snu.
// To tylko punkt startu — wpisy dziecka szybko biorą górę.
const AGE_NORMS: AgeNorm[] = [
  { untilMonths: 0, wake: [30, 60], naps: 6, napMinutes: 75, bedtime: 21 * 60 + 30 },
  { untilMonths: 2, wake: [60, 105], naps: 5, napMinutes: 70, bedtime: 21 * 60 },
  { untilMonths: 4, wake: [75, 150], naps: 4, napMinutes: 60, bedtime: 20 * 60 },
  { untilMonths: 6, wake: [120, 195], naps: 3, napMinutes: 65, bedtime: 19 * 60 + 45 },
  { untilMonths: 9, wake: [150, 225], naps: 2, napMinutes: 75, bedtime: 19 * 60 + 45 },
  { untilMonths: 13, wake: [180, 270], naps: 2, napMinutes: 70, bedtime: 19 * 60 + 45 },
  { untilMonths: 17, wake: [240, 330], naps: 1, napMinutes: 110, bedtime: 19 * 60 + 45 },
  { untilMonths: 35, wake: [300, 390], naps: 1, napMinutes: 105, bedtime: 20 * 60 },
  { untilMonths: 59, wake: [330, 420], naps: 1, napMinutes: 75, bedtime: 20 * 60 + 15 },
  { untilMonths: Infinity, wake: [600, 780], naps: 0, napMinutes: 60, bedtime: 20 * 60 + 30 },
];

/** Gdy nie znamy daty urodzenia, zaczynamy od środka pierwszego roku. */
const DEFAULT_AGE_MONTHS = 8;
const DEFAULT_MORNING_WAKE = 7 * 60;

export function ageInMonths(
  birthDateKey: string | undefined,
  now: number
): number | null {
  if (!birthDateKey || !DATE_PATTERN.test(birthDateKey)) return null;
  const birth = parseDateKey(birthDateKey);
  const today = new Date(now);
  let months =
    (today.getFullYear() - birth.getFullYear()) * 12 +
    (today.getMonth() - birth.getMonth());
  if (today.getDate() < birth.getDate()) months -= 1;
  return months < 0 ? null : months;
}

function normFor(ageMonths: number | null): AgeNorm {
  const age = ageMonths ?? DEFAULT_AGE_MONTHS;
  return (
    AGE_NORMS.find((norm) => age <= norm.untilMonths) ??
    AGE_NORMS[AGE_NORMS.length - 1]
  );
}

// ---------- Czas ----------

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function timestamp(dateKey: string, time: string): number {
  const date = parseDateKey(dateKey);
  const [hours, minutes] = time.split(':').map(Number);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

function shiftDays(ms: number, days: number): number {
  return addDays(new Date(ms), days).getTime();
}

function minutesOfDay(ms: number): number {
  const date = new Date(ms);
  return date.getHours() * 60 + date.getMinutes();
}

/** Godzina wieczorna jako ciągła liczba: 23:30 → 1410, 00:30 → 1470. */
function eveningMinutes(ms: number): number {
  const minutes = minutesOfDay(ms);
  return minutes < 12 * 60 ? minutes + DAY_MINUTES : minutes;
}

/** Moment dnia `dateKey` podany w minutach od północy (może przekroczyć 1440). */
function atMinutes(dateKey: string, minutes: number): number {
  const date = parseDateKey(dateKey);
  date.setHours(0, Math.round(minutes), 0, 0);
  return date.getTime();
}

/** Doba dziecka: do 4:00 rano to jeszcze poprzedni dzień. */
function childDayKey(ms: number): string {
  return toDateKey(new Date(ms - 4 * HOUR));
}

// ---------- Wpisy → sny ----------

type Interval = { event: LogEvent; start: number; end: number | null };

/**
 * Wpis ma jedną datę i dwie godziny. Sen, który przechodzi przez północ,
 * kończy się dzień później. Formularz ręczny podpowiada jednak dzisiejszą
 * datę także przy wpisywaniu minionej nocy („20:00–7:00, dziś”) — taki wpis
 * powstał, zanim ten sen mógł się zacząć, więc cofamy go o dobę.
 */
export function eventInterval(event: LogEvent, now: number): Interval | null {
  if (!DATE_PATTERN.test(event.date) || !TIME_PATTERN.test(event.time)) {
    return null;
  }

  let start = timestamp(event.date, event.time);
  let end: number | null = null;

  if (event.endTime) {
    if (!TIME_PATTERN.test(event.endTime)) return null;
    end = timestamp(event.date, event.endTime);
    if (end === start) return null;
    if (end < start) end = shiftDays(end, 1);
  }

  const created = event.createdAt ? Date.parse(event.createdAt) : NaN;
  const enteredBeforeStart =
    Number.isFinite(created) && start - created > HOUR;

  if (enteredBeforeStart || start > now + 5 * MINUTE) {
    start = shiftDays(start, -1);
    if (end !== null) end = shiftDays(end, -1);
  }

  return { event, start, end };
}

function classify(intervals: Interval[], bedtime: number, now: number): Sleep[] {
  const sleeps: Sleep[] = [];

  for (const item of intervals) {
    const minutes = minutesOfDay(item.start);
    const lasted = ((item.end ?? now) - item.start) / MINUTE;
    const previous = sleeps[sleeps.length - 1];
    let kind: SleepKind = 'nap';

    if (minutes < 5 * 60) {
      kind = 'night';
    } else if (minutes >= 16 * 60 && lasted >= 4 * 60) {
      kind = 'night';
    } else if (minutes >= Math.max(17 * 60, bedtime - 60)) {
      // Krótki, zakończony sen przed porą nocną to jeszcze późna drzemka.
      const lateNap =
        item.end !== null && lasted < 90 && minutes < bedtime + 30;
      kind = lateNap ? 'nap' : 'night';
    } else if (
      minutes < 8 * 60 &&
      previous?.kind === 'night' &&
      previous.end !== null &&
      item.start - previous.end <= 45 * MINUTE
    ) {
      // Pobudka o świcie i dalszy sen — wciąż ta sama noc.
      kind = 'night';
    }

    sleeps.push({ ...item, kind, wakeUps: [] });
  }

  // Dziecko odłożone na noc, które obudziło się po chwili i zaraz zasnęło
  // znowu: pierwszy kawałek to też noc, a nie drzemka.
  for (let i = sleeps.length - 2; i >= 0; i -= 1) {
    const sleep = sleeps[i];
    const following = sleeps[i + 1];
    if (
      sleep.kind === 'nap' &&
      following.kind === 'night' &&
      sleep.end !== null &&
      minutesOfDay(sleep.start) >= Math.max(17 * 60, bedtime - 60) &&
      following.start - sleep.end <= 45 * MINUTE
    ) {
      sleep.kind = 'night';
    }
  }

  return sleeps;
}

/** Sny w kolejności, z przebudzeniami; duble i zapomniane wpisy odpadają. */
function collectSleeps(events: LogEvent[], now: number, bedtime: number): Sleep[] {
  // Dzień zapasu, żeby nie uciąć pierwszej nocy z okresu nauki.
  const oldest = toDateKey(addDays(new Date(now), -(LEARNING_DAYS + 2)));
  const intervals: Interval[] = [];
  const wakeUps: WakeUp[] = [];

  for (const event of events) {
    const isSleep = event.activityId === SLEEP_ACTIVITY_ID;
    const isWakeUp = event.activityId === WAKE_UP_ACTIVITY_ID;
    if ((!isSleep && !isWakeUp) || event.date < oldest) continue;

    const interval = eventInterval(event, now);
    if (!interval) continue;
    (isSleep ? intervals : wakeUps).push(interval);
  }

  // Przy tym samym początku najpierw dłuższy — krótszy jest wtedy dublem.
  intervals.sort(
    (a, b) => a.start - b.start || (b.end ?? Infinity) - (a.end ?? Infinity)
  );
  wakeUps.sort((a, b) => a.start - b.start);

  const kept: Interval[] = [];
  intervals.forEach((item, index) => {
    if (item.end === null) {
      const forgotten = now - item.start > MAX_OPEN_SLEEP;
      const laterSleep = intervals
        .slice(index + 1)
        .some((other) => other.start > item.start);
      if (forgotten || laterSleep) return;
    }
    const previous = kept[kept.length - 1];
    // Oboje rodzice zapisali ten sam sen — liczymy go raz.
    if (
      previous &&
      previous.end !== null &&
      item.end !== null &&
      item.end <= previous.end
    ) {
      return;
    }
    kept.push(item);
  });

  const sleeps = classify(kept, bedtime, now);
  for (const sleep of sleeps) {
    sleep.wakeUps = wakeUps.filter(
      (wake) => wake.start >= sleep.start && wake.start < (sleep.end ?? Infinity)
    );
    if (sleep.end !== null) {
      // Przebudzenie bez końca w zakończonym śnie kończy się razem z nim.
      const sleepEnd = sleep.end;
      sleep.wakeUps = sleep.wakeUps.map((wake) => ({
        ...wake,
        end: Math.min(wake.end ?? sleepEnd, sleepEnd),
      }));
    }
  }
  return sleeps;
}

function groupNights(sleeps: Sleep[]): Night[] {
  const nights: Night[] = [];
  let previous: Sleep | null = null;

  for (const sleep of sleeps) {
    if (sleep.kind === 'night') {
      const night = nights[nights.length - 1];
      const continues =
        night &&
        previous?.kind === 'night' &&
        night.end !== null &&
        sleep.start - night.end <= 4 * HOUR;

      if (continues) {
        night.segments.push(sleep);
        night.end = sleep.end;
      } else {
        nights.push({ start: sleep.start, end: sleep.end, segments: [sleep] });
      }
    }
    previous = sleep;
  }
  return nights;
}

// ---------- Uczenie ----------

type Sample = { value: number; weight: number };

function weightedMedian(samples: Sample[]): number {
  const sorted = [...samples].sort((a, b) => a.value - b.value);
  const half = sorted.reduce((sum, item) => sum + item.weight, 0) / 2;
  let reached = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    reached += sorted[i].weight;
    if (Math.abs(reached - half) < 1e-9 && i + 1 < sorted.length) {
      return (sorted[i].value + sorted[i + 1].value) / 2;
    }
    if (reached > half) return sorted[i].value;
  }
  return sorted[sorted.length - 1].value;
}

/** Wpisy dziecka zmieszane z wartością startową (norma wieku). */
function blend(samples: Sample[], prior: number, priorWeight = PRIOR_WEIGHT): number {
  if (samples.length === 0) return prior;
  const weight = samples.reduce((sum, item) => sum + item.weight, 0);
  return (
    (weightedMedian(samples) * weight + prior * priorWeight) /
    (weight + priorWeight)
  );
}

type WindowKey = 'first' | 'middle' | 'last';

function learnRhythm(
  sleeps: Sleep[],
  nights: Night[],
  now: number,
  ageMonths: number | null
): Rhythm {
  const norm = normFor(ageMonths);
  const [wakeMin, wakeMax] = norm.wake;
  const span = wakeMax - wakeMin;
  // Czuwanie zwykle wydłuża się w ciągu dnia.
  const prior: Record<WindowKey, number> = {
    first: wakeMin + span * 0.25,
    middle: wakeMin + span * 0.5,
    last: wakeMin + span * 0.75,
  };

  const learnFrom = now - LEARNING_DAYS * DAY_MINUTES * MINUTE;
  const weightAt = (ms: number) =>
    Math.pow(0.5, (now - ms) / (HALF_LIFE_DAYS * DAY_MINUTES * MINUTE));
  const learnedDays = new Set<string>();

  // --- czuwanie i drzemki ---
  const windows: Record<WindowKey, Sample[]> = { first: [], middle: [], last: [] };
  const napSamples: Sample[] = [];

  for (let i = 0; i < sleeps.length; i += 1) {
    const sleep = sleeps[i];
    if (sleep.start < learnFrom) continue;

    if (sleep.kind === 'nap' && sleep.end !== null) {
      const minutes = (sleep.end - sleep.start) / MINUTE;
      if (minutes <= 240) {
        napSamples.push({ value: minutes, weight: weightAt(sleep.start) });
        learnedDays.add(childDayKey(sleep.start));
      }
    }

    const previous = sleeps[i - 1];
    if (!previous || previous.end === null) continue;
    if (previous.kind === 'night' && sleep.kind === 'night') continue;

    const key: WindowKey =
      previous.kind === 'night' ? 'first' : sleep.kind === 'night' ? 'last' : 'middle';
    const gap = (sleep.start - previous.end) / MINUTE;
    // Dużo za długa przerwa to zwykle niezapisana drzemka, a nie czuwanie.
    if (gap < wakeMin * 0.4 || gap > wakeMax * 1.5) continue;
    windows[key].push({ value: gap, weight: weightAt(sleep.start) });
    learnedDays.add(childDayKey(sleep.start));
  }

  // Najpierw ogólnie: czy dziecko czuwa dłużej, czy krócej niż norma wieku.
  // To poprawia też te pory dnia, dla których wpisów jest jeszcze mało.
  const keys: WindowKey[] = ['first', 'middle', 'last'];
  const overall = blend(
    keys.flatMap((key) =>
      windows[key].map((sample) => ({
        value: sample.value / prior[key],
        weight: sample.weight,
      }))
    ),
    1
  );
  const learnWindow = (key: WindowKey) =>
    blend(windows[key], prior[key] * overall);

  // --- pobudka, zasypianie na noc, liczba drzemek ---
  const wakeSamples: Sample[] = [];
  const bedtimeSamples: Sample[] = [];
  const napCounts: Sample[] = [];

  nights.forEach((night, index) => {
    if (night.start >= learnFrom) {
      const evening = eveningMinutes(night.start);
      // Sen zapisany od środka nocy nie mówi, kiedy dziecko zasnęło.
      if (evening >= 17 * 60 && evening <= 25 * 60) {
        bedtimeSamples.push({ value: evening, weight: weightAt(night.start) });
        learnedDays.add(childDayKey(night.start));
      }
    }

    if (night.end === null || night.end < learnFrom) return;
    const morning = minutesOfDay(night.end);
    if (morning < 4 * 60 + 30 || morning > 11 * 60) return;
    wakeSamples.push({ value: morning, weight: weightAt(night.end) });
    // Pobudka też czegoś uczy, więc nowy dzień liczy się już od rana,
    // a nie dopiero od pierwszej drzemki.
    learnedDays.add(childDayKey(night.end));

    // Pełny dzień: znamy pobudkę i zaśnięcie na noc.
    const following = nights[index + 1];
    const wokeAt = night.end;
    if (!following || following.start - wokeAt > 20 * HOUR) return;
    const naps = sleeps.filter(
      (sleep) =>
        sleep.kind === 'nap' &&
        sleep.start >= wokeAt &&
        sleep.start < following.start
    ).length;
    // Dzień bez drzemek u dziecka, które zwykle je ma, to raczej brak wpisu.
    if (naps === 0 && norm.naps >= 2) return;
    napCounts.push({ value: naps, weight: weightAt(following.start) });
  });

  const napWeight = napCounts.reduce((sum, item) => sum + item.weight, 0);
  const napsPerDay =
    (napCounts.reduce((sum, item) => sum + item.value * item.weight, 0) +
      norm.naps * PRIOR_WEIGHT) /
    (napWeight + PRIOR_WEIGHT);

  return {
    windows: {
      first: learnWindow('first'),
      middle: learnWindow('middle'),
      last: learnWindow('last'),
    },
    napMinutes: blend(napSamples, norm.napMinutes),
    napsPerDay,
    morningWake: blend(wakeSamples, DEFAULT_MORNING_WAKE),
    bedtime: blend(bedtimeSamples, norm.bedtime),
    daysLearned: learnedDays.size,
    confidence: Math.min(1, learnedDays.size / FULL_CONFIDENCE_DAYS),
    ageMonths,
  };
}

// ---------- Plan dnia ----------

/** Po krótkiej drzemce dziecko szybciej się męczy, po długiej — wolniej. */
function windowFactor(lastNapMinutes: number | null, typicalNap: number): number {
  if (lastNapMinutes === null || typicalNap <= 0) return 1;
  return 0.8 + 0.2 * clamp(lastNapMinutes / typicalNap, 0.25, 1.25);
}

function planRestOfDay(input: {
  now: number;
  awakeSince: number;
  napsDone: number;
  lastNapMinutes: number | null;
  typicalBedtime: number;
  rhythm: Rhythm;
}): PlannedSleep[] {
  const { now, napsDone, typicalBedtime, rhythm } = input;
  const targetNaps = Math.round(rhythm.napsPerDay);
  const { windows, napMinutes } = rhythm;
  const planned: PlannedSleep[] = [];

  let awakeSince = input.awakeSince;
  let naps = napsDone;
  let factor = windowFactor(input.lastNapMinutes, napMinutes);

  while (planned.length < 8) {
    const napStart =
      awakeSince + (naps === 0 ? windows.first : windows.middle) * factor * MINUTE;
    const napFrom = Math.max(napStart, now);
    const nightNow = awakeSince + windows.last * factor * MINUTE;
    // Do nocy zostało wyraźnie więcej, niż dziecko zwykle wytrzymuje.
    const nightTooFar =
      targetNaps > 0 && typicalBedtime - nightNow > 75 * MINUTE;
    const nightAfter = (nap: number, lastWindow: number) =>
      napFrom + (nap + lastWindow) * MINUTE;

    let nap: number | null = null;
    if (
      naps < targetNaps &&
      nightAfter(napMinutes, windows.last) <= typicalBedtime + 75 * MINUTE
    ) {
      nap = napMinutes;
    } else if (nightTooFar) {
      const catnap = Math.min(napMinutes, CATNAP_MINUTES);
      if (nightAfter(catnap, windows.last * 0.85) <= typicalBedtime + 60 * MINUTE) {
        nap = catnap;
      }
    }

    if (nap === null) {
      const start =
        targetNaps === 0 && naps === 0
          ? typicalBedtime
          : clamp(
              nightNow,
              typicalBedtime - 60 * MINUTE,
              typicalBedtime + 60 * MINUTE
            );
      planned.push({
        kind: 'night',
        start,
        end: expectedMorning(Math.max(start, now), typicalBedtime, rhythm),
      });
      return planned;
    }

    const napEnd = napFrom + nap * MINUTE;
    planned.push({ kind: 'nap', start: napStart, end: napEnd });
    awakeSince = napEnd;
    naps += 1;
    factor = 1;
  }
  return planned;
}

/** Ranek po nocy zaczętej o `nightStart`; późne zaśnięcie trochę go przesuwa. */
function expectedMorning(
  nightStart: number,
  typicalBedtime: number,
  rhythm: Rhythm
): number {
  const fellAsleepAfterMidnight = minutesOfDay(nightStart) < 12 * 60;
  const morningDay = toDateKey(
    addDays(new Date(nightStart), fellAsleepAfterMidnight ? 0 : 1)
  );
  const shift = clamp(
    (nightStart - typicalBedtime) * 0.3,
    -45 * MINUTE,
    60 * MINUTE
  );
  return atMinutes(morningDay, rhythm.morningWake) + shift;
}

/** Sny, które się liczą: bez kilkuminutowych przysypiań w dzień. */
function withoutMicroNaps(sleeps: Sleep[]): Sleep[] {
  return sleeps.filter(
    (sleep) =>
      sleep.kind === 'night' ||
      sleep.end === null ||
      sleep.end - sleep.start >= MIN_NAP_MINUTES * MINUTE
  );
}

export function buildSleepPlan(
  events: LogEvent[],
  options: { birthDate?: string; now: number }
): SleepPlan {
  const { now } = options;
  const ageMonths = ageInMonths(options.birthDate, now);

  // Podział na drzemki i noce zależy od pory zasypiania, a tę poznajemy
  // z nocy — stąd dwa przejścia: najpierw z normą wieku, potem z poznaną.
  let sleeps = withoutMicroNaps(
    collectSleeps(events, now, normFor(ageMonths).bedtime)
  );
  let rhythm = learnRhythm(sleeps, groupNights(sleeps), now, ageMonths);
  const allSleeps = collectSleeps(events, now, rhythm.bedtime);
  sleeps = withoutMicroNaps(allSleeps);
  const nights = groupNights(sleeps);
  rhythm = learnRhythm(sleeps, nights, now, ageMonths);

  const last = sleeps[sleeps.length - 1] ?? null;
  const current = last && last.end === null ? last : null;
  const lastNight = nights[nights.length - 1] ?? null;
  const currentWakeUp =
    current?.wakeUps.find((wake) => wake.end === null) ?? null;

  const today = childDayKey(now);
  const typicalBedtime = atMinutes(today, rhythm.bedtime);

  // Poranna pobudka: koniec nocy, który wypadł dziś rano.
  const wokeNight = [...nights]
    .reverse()
    .find(
      (night) =>
        night.end !== null &&
        childDayKey(night.end) === today &&
        minutesOfDay(night.end) >= 4 * 60 + 30 &&
        minutesOfDay(night.end) < 12 * 60
    );
  const dayStartKnown = Boolean(wokeNight);
  const isTodaysNap = (sleep: Sleep) =>
    sleep.kind === 'nap' &&
    childDayKey(sleep.start) === today &&
    (!wokeNight || sleep.start >= (wokeNight.end ?? 0));
  // Na liście widać wszystko, co zapisano; do planu idą prawdziwe drzemki.
  const naps = allSleeps.filter(isTodaysNap);
  const napsDone = sleeps.filter(isTodaysNap).length;
  const typicalMorning = atMinutes(today, rhythm.morningWake);
  const dayStart =
    wokeNight?.end ??
    (naps.length > 0
      ? Math.min(typicalMorning, naps[0].start - 30 * MINUTE)
      : typicalMorning);

  const base = {
    current,
    currentWakeUp,
    dayStart,
    dayStartKnown,
    naps,
    lastNight,
    rhythm,
  };

  // ----- śpi -----
  if (current) {
    const wakeMinutes = current.wakeUps.reduce(
      (sum, wake) => sum + ((wake.end ?? now) - wake.start) / MINUTE,
      0
    );

    if (current.kind === 'night') {
      const nightStart = lastNight?.start ?? current.start;
      const nightBedtime = atMinutes(childDayKey(nightStart), rhythm.bedtime);
      return {
        ...base,
        state: currentWakeUp ? 'waking' : 'asleep',
        since: currentWakeUp?.start ?? current.start,
        expectedEnd: expectedMorning(nightStart, nightBedtime, rhythm),
        nightWaking: Boolean(currentWakeUp),
        next: null,
        upcoming: [],
        bedtime: nightStart,
      };
    }

    const expectedEnd =
      current.start + (rhythm.napMinutes + wakeMinutes) * MINUTE;
    const upcoming = planRestOfDay({
      now,
      awakeSince: Math.max(expectedEnd, now),
      napsDone,
      lastNapMinutes: null,
      typicalBedtime,
      rhythm,
    });
    return {
      ...base,
      state: currentWakeUp ? 'waking' : 'asleep',
      since: currentWakeUp?.start ?? current.start,
      expectedEnd,
      nightWaking: false,
      next: upcoming[0] ?? null,
      upcoming,
      bedtime: upcoming[upcoming.length - 1]?.start ?? typicalBedtime,
    };
  }

  // ----- czuwa -----
  const awakeSince = last?.end ?? null;
  const awakeMinutes = awakeSince === null ? Infinity : (now - awakeSince) / MINUTE;
  const longestPlausible = Math.max(
    6 * 60,
    normFor(ageMonths).wake[1] * 2,
    // Dziecko bez drzemek czuwa cały dzień.
    Math.round(rhythm.napsPerDay) === 0 ? 17 * 60 : 0
  );

  if (last === null || awakeSince === null || awakeMinutes > longestPlausible) {
    return {
      ...base,
      state: 'unknown',
      since: null,
      expectedEnd: null,
      nightWaking: false,
      next: null,
      upcoming: [],
      bedtime: typicalBedtime,
    };
  }

  // Noc przerwana przed świtem: to jeszcze nie poranna pobudka.
  const isNightTime = (ms: number, morning: number) =>
    minutesOfDay(ms) < morning || minutesOfDay(ms) >= 17 * 60;
  const nightWaking =
    last.kind === 'night' &&
    isNightTime(awakeSince, 4 * 60 + 30) &&
    isNightTime(now, 6 * 60);

  if (nightWaking) {
    const nightStart = lastNight?.start ?? last.start;
    const nightBedtime = atMinutes(childDayKey(nightStart), rhythm.bedtime);
    const night: PlannedSleep = {
      kind: 'night',
      start: now,
      end: expectedMorning(nightStart, nightBedtime, rhythm),
    };
    return {
      ...base,
      state: 'awake',
      since: awakeSince,
      expectedEnd: null,
      nightWaking: true,
      next: night,
      upcoming: [night],
      bedtime: nightStart,
    };
  }

  const lastNap = last.kind === 'nap' ? last : null;
  const upcoming = planRestOfDay({
    now,
    awakeSince,
    napsDone,
    lastNapMinutes:
      lastNap && lastNap.end !== null
        ? (lastNap.end - lastNap.start) / MINUTE
        : null,
    typicalBedtime,
    rhythm,
  });

  return {
    ...base,
    state: 'awake',
    since: awakeSince,
    expectedEnd: null,
    nightWaking: false,
    next: upcoming[0] ?? null,
    upcoming,
    bedtime: upcoming[upcoming.length - 1]?.start ?? typicalBedtime,
  };
}

// ---------- Podsumowania ----------

/** Ile dziecko naprawdę przespało (bez przebudzeń), w minutach. */
export function sleptMinutes(sleep: Sleep, now: number): number {
  const total = (sleep.end ?? now) - sleep.start;
  const awake = sleep.wakeUps.reduce(
    (sum, wake) => sum + ((wake.end ?? now) - wake.start),
    0
  );
  return Math.max(0, Math.round((total - awake) / MINUTE));
}

export type NightBreak = {
  start: number;
  end: number | null;
  /** `null` — przerwa wynika z dwóch osobno zapisanych snów. */
  event: LogEvent | null;
};

/** Wszystkie przebudzenia w nocy: zaznaczone i przerwy między kawałkami snu. */
export function nightBreaks(night: Night): NightBreak[] {
  const breaks: NightBreak[] = [];
  night.segments.forEach((segment, index) => {
    const previous = night.segments[index - 1];
    if (previous && previous.end !== null && segment.start > previous.end) {
      breaks.push({ start: previous.end, end: segment.start, event: null });
    }
    for (const wake of segment.wakeUps) {
      breaks.push({ start: wake.start, end: wake.end, event: wake.event });
    }
  });
  return breaks.sort((a, b) => a.start - b.start);
}

/**
 * Wpisy do pokazania w danym dniu. Noc zaczęta wczoraj, a zakończona dziś,
 * należy do obu dni — inaczej po porannej pobudce brakowałoby jej
 * w „Dzisiaj”.
 */
export function eventsForDay(
  events: LogEvent[],
  dateKey: string,
  now: number
): LogEvent[] {
  return events.filter((event) => {
    if (event.date === dateKey) return true;
    if (event.activityId !== SLEEP_ACTIVITY_ID || !event.endTime) return false;
    const interval = eventInterval(event, now);
    return (
      interval !== null &&
      interval.end !== null &&
      toDateKey(new Date(interval.end)) === dateKey
    );
  });
}

/** Godzina wpisu na osi danego dnia (dla nocy z wczoraj — pobudka). */
export function timeOnDay(event: LogEvent, dateKey: string): string {
  return event.date !== dateKey && event.endTime ? event.endTime : event.time;
}

/** Ostatni moment nie późniejszy niż `now`, w którym zegar wskazywał tę godzinę. */
export function latestMomentAt(clock: Date, now: number): number {
  const moment = new Date(now);
  moment.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  return moment.getTime() <= now ? moment.getTime() : shiftDays(moment.getTime(), -1);
}

/** Ta godzina wewnątrz przedziału albo `null`, gdy do niego nie należy. */
export function momentWithin(
  clock: Date,
  from: number,
  to: number
): number | null {
  const moment = new Date(from);
  moment.setHours(clock.getHours(), clock.getMinutes(), 0, 0);
  const sameDay = moment.getTime();
  const candidate = sameDay >= from ? sameDay : shiftDays(sameDay, 1);
  return candidate <= to ? candidate : null;
}
