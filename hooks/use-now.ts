import { toDateKey } from '@/lib/dates';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function readMinute(): string {
  const now = new Date();
  return `${toDateKey(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function readDay(): string {
  return toDateKey(new Date());
}

/**
 * Wartość zależna od zegara, odświeżana co minutę i po powrocie aplikacji
 * z tła. Ekrany zakładek żyją od uruchomienia aplikacji — bez tego po
 * północy „Dzisiaj” trzymało wczorajszą datę i nowe wpisy się nie
 * pokazywały. Gdy wartość się nie zmienia, React nie renderuje ekranu.
 */
function useClockValue(read: () => string): string {
  const [value, setValue] = useState(read);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule() {
      if (timer) clearTimeout(timer);
      const now = new Date();
      const msToNextMinute =
        60_000 - (now.getSeconds() * 1000 + now.getMilliseconds());
      timer = setTimeout(tick, msToNextMinute + 50);
    }

    function tick() {
      setValue(read());
      schedule();
    }

    schedule();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') tick();
    });

    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [read]);

  return value;
}

/** Dzisiejsza data jako klucz `RRRR-MM-DD`. */
export function useTodayKey(): string {
  return useClockValue(readDay);
}

/** Bieżąca data i godzina: `{ dateKey: 'RRRR-MM-DD', time: 'GG:MM' }`. */
export function useCurrentMinute(): { dateKey: string; time: string } {
  const value = useClockValue(readMinute);
  const [dateKey, time] = value.split(' ');
  return { dateKey, time };
}

function readMinuteStamp(): string {
  return String(Math.floor(Date.now() / 60_000));
}

/** Początek bieżącej minuty w milisekundach — do liczenia „od” i „za ile”. */
export function useNowMinute(): number {
  return Number(useClockValue(readMinuteStamp)) * 60_000;
}
