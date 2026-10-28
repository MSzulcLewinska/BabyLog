import { type FieldFocusInfo, subscribeFieldFocus } from '@/lib/keyboard-focus';
import { useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type KeyboardAwareFormProps = {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  extraScrollHeight?: number;
};

const FOCUS_MARGIN = 24;

export default function KeyboardAwareForm({
  children,
  contentContainerStyle,
  extraScrollHeight = 0,
}: KeyboardAwareFormProps) {
  const scrollViewRef = useRef<ScrollView>(null);
  const containerRef = useRef<View>(null);
  const scrollYRef = useRef(0);
  const lastFocusRef = useRef<FieldFocusInfo | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const insets = useSafeAreaInsets();

  const scrollFieldIntoView = useCallback(
    (info: FieldFocusInfo, kbHeight: number) => {
      // Ekran w tle nie może przewijać swojego formularza.
      if (!isFocusedRef.current) return;
      if (!Number.isFinite(info.pageY) || info.pageY <= 0) return;

      containerRef.current?.measureInWindow((_x, windowY, _w, windowHeight) => {
        if (!Number.isFinite(windowY) || !Number.isFinite(windowHeight)) return;
        if (windowHeight <= 0) return;

        const visibleTop = windowY + FOCUS_MARGIN;
        const keyboardOverlap = Platform.OS === 'ios' ? kbHeight : 0;
        const visibleBottom =
          windowY +
          windowHeight -
          keyboardOverlap -
          extraScrollHeight -
          FOCUS_MARGIN;
        const fieldTop = info.pageY;
        const fieldBottom = info.pageY + info.height;

        let delta = 0;
        if (fieldBottom > visibleBottom) {
          delta = fieldBottom - visibleBottom;
        } else if (fieldTop < visibleTop) {
          delta = fieldTop - visibleTop;
        }

        if (delta === 0) return;

        scrollViewRef.current?.scrollTo({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      });
    },
    [extraScrollHeight]
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const height = event.endCoordinates?.height ?? 0;
      setKeyboardHeight(height);
      if (lastFocusRef.current) {
        requestAnimationFrame(() => {
          if (lastFocusRef.current) {
            scrollFieldIntoView(lastFocusRef.current, height);
          }
        });
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      lastFocusRef.current = null;
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollFieldIntoView]);

  useEffect(
    () =>
      subscribeFieldFocus((info) => {
        if (!isFocusedRef.current) return;
        lastFocusRef.current = info;
        requestAnimationFrame(() => {
          scrollFieldIntoView(info, keyboardHeight);
        });
      }),
    [scrollFieldIntoView, keyboardHeight]
  );

  const basePaddingBottom = StyleSheet.flatten(contentContainerStyle ?? {})
    .paddingBottom as number | undefined;

  return (
    <View style={styles.container} ref={containerRef} collapsable={false}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={[
          styles.scrollContent,
          contentContainerStyle,
          {
            // Pole i przycisk muszą zmieścić się nad klawiaturą —
            // dodajemy jej wysokość do dolnego odstępu. Pasek gestowy
            // uwzględniamy tylko przy zamkniętej klawiaturze, bo wtedy
            // nie zasłania go klawiatura.
            paddingBottom:
              (basePaddingBottom ?? 0) +
              (keyboardHeight > 0 ? keyboardHeight : Math.max(insets.bottom, 14)),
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
