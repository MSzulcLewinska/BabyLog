import { Palette } from '@/constants/theme';
import { notifyFieldFocused } from '@/lib/keyboard-focus';
import { useRef } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';

type FormFieldProps = TextInputProps & {
  label: string;
};

export function FormField({ label, style, multiline, onFocus, ...props }: FormFieldProps) {
  const wrapRef = useRef<View>(null);

  const reportPosition = () => {
    const node = wrapRef.current;
    if (!node) return;

    // `measure` na zwiniętym (collapsable) View zwraca same zera —
    // wtedy formularz przewijał się na samą górę. Dodatkowo
    // odrzucamy niepoprawny pomiar zamiast go używać.
    node.measureInWindow((_x, pageY, _width, height) => {
      if (!Number.isFinite(pageY) || !Number.isFinite(height)) return;
      if (pageY <= 0 || height <= 0) return;
      notifyFieldFocused({ pageY, height });
    });
  };

  return (
    <View ref={wrapRef} collapsable={false}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={Palette.textMuted}
        multiline={multiline}
        onFocus={(event) => {
          // Najpierw pokazujemy klawiaturę, potem (po przeliczeniu układu)
          // mierzymy pole, żeby przewinąć dokładnie tam.
          requestAnimationFrame(() => reportPosition());
          setTimeout(reportPosition, 250);
          onFocus?.(event);
        }}
        style={[styles.input, multiline && styles.multiline, style]}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: Palette.text,
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    minHeight: 54,
    backgroundColor: Palette.greenSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.greenMuted,
    paddingHorizontal: 14,
    fontSize: 16,
    color: Palette.text,
  },
  multiline: {
    minHeight: 92,
    paddingTop: 14,
    textAlignVertical: 'top',
  },
});
