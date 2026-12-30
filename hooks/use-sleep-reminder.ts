import { useLiveData } from '@/hooks/use-live-data';
import type { SleepPlan } from '@/lib/sleep';
import {
  loadSleepReminderEnabled,
  syncSleepReminder,
} from '@/lib/sleep-reminder';
import { sleepReminder, type SleepReminder } from '@/lib/sleep-text';
import { useEffect } from 'react';

/** Pilnuje, żeby przypomnienie szło za planem snu. */
export function useSleepReminder(
  plan: SleepPlan,
  childName: string | undefined
): void {
  const enabled = useLiveData(loadSleepReminderEnabled);
  // Tekst jako klucz: plan przelicza się co minutę, ale powiadomienie
  // ustawiamy tylko wtedy, gdy naprawdę się zmieniło.
  const wanted = enabled
    ? JSON.stringify(sleepReminder(plan, childName))
    : 'null';

  useEffect(() => {
    if (enabled === null) return;
    void syncSleepReminder(JSON.parse(wanted) as SleepReminder | null);
  }, [enabled, wanted]);

  // Wylogowanie zamyka ekran główny — przypomnienie znika razem z nim.
  useEffect(
    () => () => {
      void syncSleepReminder(null);
    },
    []
  );
}
