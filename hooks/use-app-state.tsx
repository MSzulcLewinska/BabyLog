import {
  registerPushToken,
  syncPlanNotifications,
} from '@/lib/notifications';
import { loadSession, saveSession } from '@/lib/supabase';
import {
  acceptPrivacy,
  accountsByEmail,
  createChildWithOwner,
  hasAcceptedPrivacy,
  hasSavedChild,
  loadPlans,
  loadUser,
  logAccess,
  loginByEmail,
  migrateLocalToCloud,
  saveUser,
  signOut as storageSignOut,
  syncAccountEmailToAll,
} from '@/lib/storage';
import type { AccountChild } from '@/lib/storage';
import type { UserAccount } from '@/lib/types';
import * as Notifications from 'expo-notifications';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState as RNAppState } from 'react-native';

type AppStateValue = {
  ready: boolean;
  signedIn: boolean;
  onboarded: boolean;
  privacyAccepted: boolean;
  acceptPrivacyPolicy: () => Promise<void>;
  signIn: (user?: Partial<UserAccount>) => Promise<void>;
  loginWithEmail: (email: string, childId?: string) => Promise<void>;
  findAccounts: (email: string) => Promise<AccountChild[]>;
  completeSetup: (name: string, photoUri?: string) => Promise<void>;
  markJoined: () => void;
  signOut: () => Promise<void>;
};

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [userName, setUserName] = useState('');

  const activateAccount = useCallback(
    async (
      childId: string,
      deviceId: string,
      secret: string,
      email: string,
      memberName: string
    ) => {
      await saveSession({ childId, deviceId, secret });
      void logAccess();

      const account: UserAccount = {
        id: `email-${Date.now()}`,
        provider: 'email',
        email,
        name: memberName,
        signedInAt: new Date().toISOString(),
      };

      const existingUser = await loadUser();
      if (existingUser?.privacyAccepted) {
        account.privacyAccepted = true;
      }

      await saveUser(account);
      setUserName(memberName);
      setSignedIn(true);
      setPrivacyAccepted(Boolean(account.privacyAccepted));
      setOnboarded(true);
      void registerPushToken();
    },
    []
  );

  useEffect(() => {
    let active = true;
    let sub: Notifications.Subscription | null = null;

    const boot = async () => {
      const [user, session, accepted] = await Promise.all([
        loadUser(),
        loadSession(),
        hasAcceptedPrivacy(),
      ]);

      if (!session && user) {
        // Stare dane lokalne (przed Supabase) — jednorazowa migracja do chmury
        await migrateLocalToCloud(user.name || 'Rodzic', user.email);
      }

      const finalSession = session ?? (await loadSession());
      const childSaved = await hasSavedChild();

      if (finalSession) {
        void registerPushToken();
        void logAccess();

        // Nasłuchuj push — po odebraniu synchronizuj plany
        sub = Notifications.addNotificationReceivedListener(
          (notification) => {
            const data = notification.request.content.data as Record<string, unknown>;
            if (data?.type === 'plan_changed') {
              void (async () => {
                try {
                  const plans = await loadPlans();
                  await syncPlanNotifications(plans);
                } catch {
                  // cicho
                }
              })();
            }
          }
        );
      }

      if (!active) return;

      setUserName(user?.name ?? '');
      setSignedIn(Boolean(user) || Boolean(finalSession));
      setPrivacyAccepted(accepted);
      setOnboarded(Boolean(finalSession) || childSaved);
      setReady(true);
    };

    void boot();

    const appSub = RNAppState.addEventListener('change', (status) => {
      if (status === 'active') void logAccess();
    });

    return () => {
      active = false;
      sub?.remove();
      appSub.remove();
    };
  }, []);

  const signIn = useCallback(async (user?: Partial<UserAccount>) => {
    const account: UserAccount = {
      id: user?.id ?? `local-${Date.now()}`,
      provider: user?.provider ?? 'local',
      email: user?.email,
      name: user?.name,
      signedInAt: new Date().toISOString(),
    };
    const [session, child] = await Promise.all([
      loadSession(),
      hasSavedChild(),
    ]);

    // Konto jest już na tym urządzeniu (np. po dołączeniu kodem) — tylko
    // podpinamy e-mail do istniejącego profilu.
    if (session || child) {
      // Ten sam e-mail może już należeć do innego profilu w chmurze.
      // Nie nadpisujemy wtedy nazwy — konta z jednym e-mailem muszą
      // mieć jedno imię.
      if (account.email) {
        const existing = await accountsByEmail(account.email);
        if (existing.length > 0) {
          const known = await loadUser();
          const knownName = known?.name?.trim();
          if (knownName) {
            account.name = knownName;
          }
        }
      }

      await saveUser(account);
      setUserName(account.name ?? '');
      setSignedIn(true);
      setPrivacyAccepted(Boolean(user?.privacyAccepted));

      if (account.email) {
        try {
          await syncAccountEmailToAll(account.email);
        } catch {
          // best effort — pełna informacja na ekranie Moje konto
        }
      }
      setOnboarded(true);
      return;
    }

    // Brak sesji na urządzeniu. Jeśli e-mail jest już w bazie, nie zakładamy
    // nowego konta — trzeba się po prostu zalogować lub dołączyć kodem.
    if (account.email) {
      const existing = await accountsByEmail(account.email);

      if (existing.length > 0) {
        throw new Error('EMAIL_ZAJETY');
      }
    }

    await saveUser(account);
    setUserName(account.name ?? '');
    setSignedIn(true);
    setPrivacyAccepted(Boolean(user?.privacyAccepted));
    setOnboarded(false);
  }, []);

  const completeSetup = useCallback(
    async (name: string, photoUri?: string) => {
      const user = await loadUser();

      // Druga linia obrony przed założeniem konta na zajęty e-mail.
      // Ten sam e-mail może dodać kolejne dziecko dopiero przez
      // Ustawienia → Moje dzieci / Dodaj dziecko, nie przez rejestrację.
      if (user?.email) {
        const existing = await accountsByEmail(user.email);
        if (existing.length > 0) {
          throw new Error('EMAIL_ZAJETY');
        }
      }

      await createChildWithOwner(
        name.trim(),
        photoUri,
        userName.trim() || 'Rodzic',
        user?.email,
      );
      void registerPushToken();
      setOnboarded(true);
    },
    [userName]
  );

  const findAccounts = useCallback(
    (email: string) => accountsByEmail(email.trim()),
    []
  );

  const loginWithEmail = useCallback(
    async (email: string, childId?: string) => {
      const accounts = await accountsByEmail(email);

      if (accounts.length === 0) {
        // starsza baza bez accounts_by_email — próbujemy starego wywołania
        const fallback = await loginByEmail(email.trim());
        if (!fallback) {
          throw new Error(
            'Nie znaleziono konta z tym adresem e-mail. Sprawdź adres lub dołącz kodem.'
          );
        }
        await activateAccount(
          fallback.childId,
          fallback.deviceId,
          fallback.secret,
          email.trim(),
          fallback.memberName
        );
        return;
      }

      const chosen = childId
        ? accounts.find((account) => account.childId === childId)
        : accounts[0];

      if (!chosen) {
        throw new Error('Nie znaleziono konta z tym adresem e-mail.');
      }

      await activateAccount(
        chosen.childId,
        chosen.deviceId,
        chosen.secret,
        email.trim(),
        chosen.memberName
      );
    },
    [activateAccount]
  );

  const markJoined = useCallback(() => {
    setSignedIn(true);
    setOnboarded(true);
  }, []);

  const acceptPrivacyPolicy = useCallback(async () => {
    await acceptPrivacy();
    setPrivacyAccepted(true);
  }, []);

  const signOut = useCallback(async () => {
    await storageSignOut();
    setUserName('');
    setSignedIn(false);
    setOnboarded(false);
    setPrivacyAccepted(false);
  }, []);

  const value = useMemo(
    () => ({
      ready,
      signedIn,
      onboarded,
      privacyAccepted,
      acceptPrivacyPolicy,
      signIn,
      loginWithEmail,
      findAccounts,
      completeSetup,
      markJoined,
      signOut,
    }),
    [
      ready,
      signedIn,
      onboarded,
      privacyAccepted,
      acceptPrivacyPolicy,
      signIn,
      loginWithEmail,
      findAccounts,
      completeSetup,
      markJoined,
      signOut,
    ]
  );

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateValue {
  const context = useContext(AppStateContext);

  if (!context) {
    throw new Error('useAppState must be used within AppStateProvider');
  }

  return context;
}
