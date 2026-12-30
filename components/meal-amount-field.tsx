import { FormField } from '@/components/form-field';
import { Palette } from '@/constants/theme';
import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';

/** Przystanki suwaka — od najmniejszej do największej ilości. */
const AMOUNT_STOPS = [
  'kilka łyżek',
  'ćwierć porcji',
  'pół porcji',
  'trzy czwarte porcji',
  'cała porcja',
];

const LAST_STOP = AMOUNT_STOPS.length - 1;
const THUMB_SIZE = 30;

type MealAmountFieldProps = {
  value: string;
  onChange: (value: string) => void;
};

function clampRatio(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Ile dziecko zjadło: suwak od „kilka łyżek” do „cała porcja”. Dopóki nikt
 * go nie ruszy, ilość jest pusta (jest opcjonalna). Dokładną wartość, np.
 * „3 łyżki”, można wpisać ręcznie.
 */
export function MealAmountField({ value, onChange }: MealAmountFieldProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const grant = useRef({ startX: 0, pageX: 0 });

  const stopIndex = AMOUNT_STOPS.indexOf(value);
  const hasValue = value.trim().length > 0;
  const onSlider = stopIndex >= 0;
  const ratio = dragRatio ?? (onSlider ? stopIndex / LAST_STOP : 0);

  const moveTo = (x: number) => {
    if (trackWidth <= 0) return;
    const next = clampRatio(x / trackWidth);
    setDragRatio(next);
    const stop = AMOUNT_STOPS[Math.round(next * LAST_STOP)];
    if (stop !== value) onChange(stop);
  };

  const handleGrant = (event: GestureResponderEvent) => {
    // Dzieci suwaka mają pointerEvents="none", więc locationX liczy się
    // zawsze od lewej krawędzi obszaru dotyku.
    const startX = event.nativeEvent.locationX - THUMB_SIZE / 2;
    grant.current = { startX, pageX: event.nativeEvent.pageX };
    moveTo(startX);
    // `true` blokuje przewijanie formularza, gdy palec prowadzi suwak.
    return true;
  };

  const step = (direction: 1 | -1) => {
    const from = onSlider ? stopIndex : direction === 1 ? -1 : 1;
    onChange(AMOUNT_STOPS[Math.min(LAST_STOP, Math.max(0, from + direction))]);
  };

  return (
    <View>
      <View style={styles.card}>
        <View style={styles.valueRow}>
          <Text
            style={[styles.value, !hasValue && styles.valueEmpty]}
            numberOfLines={2}
          >
            {hasValue ? value : 'Przesuń, ile zjadło'}
          </Text>
          {hasValue ? (
            <Pressable hitSlop={10} onPress={() => onChange('')}>
              <Text style={styles.link}>Wyczyść</Text>
            </Pressable>
          ) : null}
        </View>

        <View
          style={styles.touchArea}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Ilość posiłku"
          accessibilityValue={{ text: hasValue ? value : 'nie wybrano' }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            step(event.nativeEvent.actionName === 'increment' ? 1 : -1)
          }
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={handleGrant}
          onResponderMove={(event) =>
            moveTo(
              grant.current.startX +
                event.nativeEvent.pageX -
                grant.current.pageX
            )
          }
          onResponderRelease={() => setDragRatio(null)}
          onResponderTerminate={() => setDragRatio(null)}
        >
          <View
            pointerEvents="none"
            style={styles.track}
            onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
          >
            <View
              style={[
                styles.fill,
                { width: `${(onSlider || dragRatio !== null ? ratio : 0) * 100}%` },
              ]}
            />
            {AMOUNT_STOPS.map((stop, index) => (
              <View
                key={stop}
                style={[
                  styles.tick,
                  { left: `${(index / LAST_STOP) * 100}%` },
                  onSlider && index <= stopIndex && styles.tickOn,
                ]}
              />
            ))}
            <View
              style={[
                styles.thumb,
                { left: `${ratio * 100}%` },
                !onSlider && dragRatio === null && styles.thumbIdle,
              ]}
            />
          </View>
        </View>

        <View style={styles.ends}>
          <Text style={styles.endLabel}>kilka łyżek</Text>
          <Text style={[styles.endLabel, styles.endLabelRight]}>
            cała porcja
          </Text>
        </View>
      </View>

      {typing ? (
        <FormField
          label="Dokładna ilość"
          value={onSlider ? '' : value}
          onChangeText={onChange}
          placeholder="np. 3 łyżki"
        />
      ) : (
        <Pressable
          style={styles.typeLink}
          hitSlop={8}
          onPress={() => setTyping(true)}
        >
          <Text style={styles.link}>Wpisz dokładną ilość</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 12,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 26,
  },
  value: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: Palette.greenDark,
  },
  valueEmpty: {
    fontSize: 15,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  touchArea: {
    height: 52,
    justifyContent: 'center',
    paddingHorizontal: THUMB_SIZE / 2,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.border,
  },
  fill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.green,
  },
  tick: {
    position: 'absolute',
    top: 2,
    width: 4,
    height: 4,
    marginLeft: -2,
    borderRadius: 2,
    backgroundColor: Palette.textMuted,
  },
  tickOn: {
    backgroundColor: '#FFFFFF',
  },
  thumb: {
    position: 'absolute',
    top: 4 - THUMB_SIZE / 2,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    marginLeft: -THUMB_SIZE / 2,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: Palette.green,
  },
  thumbIdle: {
    borderColor: Palette.textMuted,
  },
  ends: {
    flexDirection: 'row',
  },
  endLabel: {
    flex: 1,
    fontSize: 12,
    color: Palette.textSecondary,
  },
  endLabelRight: {
    textAlign: 'right',
  },
  typeLink: {
    marginTop: 12,
    alignSelf: 'stretch',
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.greenDark,
  },
});
