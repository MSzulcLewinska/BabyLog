import { formatDurationMinutes, formatTime } from '@/lib/dates';
import type { SleepPlan } from '@/lib/sleep';

const MINUTE = 60_000;

export function clockText(ms: number): string {
  return formatTime(new Date(ms));
}

/** Przewidywana godzina, zaokrąglona do 5 minut — dokładniej się nie da. */
export function aboutText(ms: number): string {
  return `ok. ${clockText(Math.round(ms / (5 * MINUTE)) * 5 * MINUTE)}`;
}

/** Minuty od północy (np. średnia pora zasypiania) jako „ok. 20:15”. */
export function aboutMinutesOfDay(minutes: number): string {
  const date = new Date();
  date.setHours(0, Math.round(minutes), 0, 0);
  return aboutText(date.getTime());
}

export function durationBetween(start: number, end: number): string {
  return formatDurationMinutes((end - start) / MINUTE);
}

export type SleepHeadline = { label: string; value: string; hint: string };

/** Najważniejsza informacja o śnie „na teraz” — na ekran Sen i na „Dzisiaj”. */
export function sleepHeadline(plan: SleepPlan, now: number): SleepHeadline {
  const since = plan.since ?? now;
  const elapsed = durationBetween(since, now);

  if (plan.state === 'asleep') {
    const end = plan.expectedEnd;
    return {
      label: 'Śpi od',
      value: elapsed,
      hint:
        end === null
          ? ''
          : end > now
            ? `obudzi się ${aboutText(end)}`
            : 'śpi dłużej niż zwykle',
    };
  }

  if (plan.state === 'waking') {
    return {
      label: 'Przebudzenie',
      value: elapsed,
      hint: `nie śpi od ${clockText(since)}`,
    };
  }

  if (plan.state === 'awake' && plan.nightWaking) {
    return {
      label: 'Nie śpi w nocy od',
      value: elapsed,
      hint: plan.next ? `poranek ${aboutText(plan.next.end)}` : '',
    };
  }

  if (plan.state === 'awake' && plan.next) {
    const isNight = plan.next.kind === 'night';
    const left = Math.round((plan.next.start - now) / MINUTE);
    const awake = `nie śpi ${elapsed}`;

    if (left > 0) {
      return {
        label: isNight ? 'Sen nocny za' : 'Drzemka za',
        value: formatDurationMinutes(left),
        hint: `${aboutText(plan.next.start)} · ${awake}`,
      };
    }
    return {
      label: isNight ? 'Pora na sen nocny' : 'Pora na drzemkę',
      value: 'teraz',
      hint: awake,
    };
  }

  return {
    label: 'Kiedy następny sen?',
    value: '?',
    hint: 'Zapisz ostatni sen, a policzę',
  };
}

export const REMINDER_LEAD_MINUTES = 10;

export type SleepReminder = {
  /** Kiedy ma przyjść powiadomienie. */
  at: number;
  /** Początek czuwania, którego dotyczy — jedno czuwanie, jedno przypomnienie. */
  since: number;
  title: string;
  body: string;
};

// Bez form typu „gotowa/gotowy” — nie znamy płci dziecka.
const NAP_REMINDERS = [
  (name: string) =>
    `${name} powoli szykuje się do drzemki. Pora na przytulasy i spokojniejszą zabawę.`,
  (name: string) =>
    `Przygaście światło i zwolnijcie tempo. ${name} zaraz odpocznie, Ty może też.`,
  (name: string) =>
    `${name} chętnie posłucha teraz cichej kołysanki. Miłej drzemki!`,
];

const NIGHT_REMINDERS = [
  (name: string) =>
    `${name} powoli szykuje się do snu. Piżamka, bajka, buziak i dobranoc.`,
  (name: string) =>
    `Kolejny wspólny dzień za Wami. ${name} niedługo odpłynie do krainy snów.`,
  (name: string) =>
    `Pora się wyciszyć: ${name} czeka na przytulenie i cichą kołysankę.`,
];

/**
 * Miłe przypomnienie 10 minut przed przewidywanym snem. `null`, gdy nie ma
 * o czym przypominać: dziecko śpi, to pobudka w środku nocy albo za mało
 * wpisów, żeby cokolwiek przewidzieć.
 */
export function sleepReminder(
  plan: SleepPlan,
  childName: string | undefined
): SleepReminder | null {
  if (plan.state !== 'awake' || plan.nightWaking) return null;
  if (!plan.next || plan.since === null) return null;

  // Ta sama godzina, którą widać na ekranie („ok. 14:05”).
  const start = Math.round(plan.next.start / (5 * MINUTE)) * 5 * MINUTE;
  const at = start - REMINDER_LEAD_MINUTES * MINUTE;
  const name = childName?.trim() || 'Maluch';
  const isNight = plan.next.kind === 'night';
  const texts = isNight ? NIGHT_REMINDERS : NAP_REMINDERS;
  // Teksty się zmieniają, ale przy przeliczaniu planu zostaje ten sam.
  const pick = Math.floor(plan.since / (60 * MINUTE)) % texts.length;

  return {
    at,
    since: plan.since,
    title: `${isNight ? '🌙 Niedługo sen nocny' : '☁️ Niedługo drzemka'}, ${aboutText(start)}`,
    body: texts[pick](name),
  };
}
