import { subscribeFieldFocus } from '@/lib/keyboard-focus';
import { useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type KeyboardAwareFormProps = {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  extraScrollHeight?: number;
};

/** Odstęp między polem a klawiaturą / górną krawędzią formularza. */
const FOCUS_MARGIN = 24;

export default function KeyboardAwareForm({
  children,
  contentContainerStyle,
  extraScrollHeight = 0,
}: KeyboardAwareFormProps) {
  const scrollViewRef = useRef<ScrollView>(null);
  const containerRef = useRef<View>(null);
  const scrollYRef = useRef(0);
  // Górna krawędź klawiatury we współrzędnych ekranu (null = schowana).
  const keyboardTopRef = useRef<number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const insets = useSafeAreaInsets();

  /**
   * Przewija tak, żeby aktywne pole było widoczne nad klawiaturą.
   * Pozycję pola i formularza mierzymy za każdym razem od nowa, więc
   * wielokrotne wywołanie nie przesuwa widoku dalej (wcześniej każde
   * zdarzenie klawiatury dokładało to samo przesunięcie).
   */
  const ensureFocusedFieldVisible = useCallback(() => {
    // Ekran w tle nie może przewijać swojego formularza.
    if (!isFocusedRef.current) return;

    const keyboardTop = keyboardTopRef.current;
    if (keyboardTop === null) return;

    const input = TextInput.State.currentlyFocusedInput();
    const container = containerRef.current;
    if (!input || !container) return;

    container.measureInWindow((_cx, containerY, _cw, containerHeight) => {
      if (!Number.isFinite(containerY) || !Number.isFinite(containerHeight)) return;
      if (containerHeight <= 0) return;

      input.measureInWindow((_x, fieldY, _w, fieldHeight) => {
        if (!Number.isFinite(fieldY) || !Number.isFinite(fieldHeight)) return;
        if (fieldHeight <= 0) return;

        // Przy edge-to-edge (Android 15+, SDK 54) okno nie kurczy się pod
        // klawiaturę — dolną granicą jest więc górna krawędź klawiatury,
        // a nie dół formularza.
        const visibleTop = containerY + FOCUS_MARGIN;
        const visibleBottom =
          Math.min(containerY + containerHeight, keyboardTop) -
          extraScrollHeight -
          FOCUS_MARGIN;

        if (visibleBottom <= visibleTop) return;

        const fieldTop = fieldY;
        const fieldBottom = fieldY + fieldHeight;
        let delta = 0;

        if (fieldHeight > visibleBottom - visibleTop) {
          // Wysokie pole (długa notatka) — pokazujemy jego dół, gdzie
          // jest kursor przy pisaniu.
          delta = fieldBottom - visibleBottom;
        } else if (fieldBottom > visibleBottom) {
          delta = fieldBottom - visibleBottom;
        } else if (fieldTop < visibleTop) {
          delta = fieldTop - visibleTop;
        }

        if (Math.abs(delta) < 1) return;

        scrollViewRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      });
    });
  }, [extraScrollHeight]);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const height = event.endCoordinates?.height ?? 0;
      const screenY = event.endCoordinates?.screenY;
      keyboardTopRef.current =
        typeof screenY === 'number' && Number.isFinite(screenY) ? screenY : null;
      setKeyboardHeight(height);
      // Czekamy, aż formularz dostanie dodatkowy dolny odstęp — dopiero
      // wtedy da się przewinąć ostatnie pola nad klawiaturę.
      setTimeout(ensureFocusedFieldVisible, Platform.OS === 'ios' ? 0 : 60);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardTopRef.current = null;
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [ensureFocusedFieldVisible]);

  useEffect(
    () =>
      subscribeFieldFocus(() => {
        requestAnimationFrame(ensureFocusedFieldVisible);
      }),
    [ensureFocusedFieldVisible]
  );

  const basePaddingBottom = StyleSheet.flatten(contentContainerStyle ?? {})
    .paddingBottom as number | undefined;
  const gestureBarSpace = Math.max(insets.bottom, 14);

  return (
    <View style={styles.container} ref={containerRef} collapsable={false}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          contentContainerStyle,
          {
            // Pole i przycisk muszą dać się przewinąć nad klawiaturę.
            // Na Androidzie klawiatura przykrywa też pasek gestowy, więc
            // dodajemy go do wysokości klawiatury. Na iOS odstęp dodaje
            // sam ScrollView (automaticallyAdjustKeyboardInsets).
            paddingBottom:
              (basePaddingBottom ?? 0) +
              (keyboardHeight > 0 && Platform.OS !== 'ios'
                ? keyboardHeight + gestureBarSpace
                : gestureBarSpace),
          },
        ]}
        onScroll={(event) => {
          scrollYRef.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>{children}</View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,
  },

  content: {
    flexGrow: 1,
  },
});
