import { Palette } from '@/constants/theme';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  danger?: boolean;
  variant?: 'primary' | 'secondary';
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({
  label,
  onPress,
  danger,
  variant = 'primary',
  style,
}: PrimaryButtonProps) {
  return (
    <Pressable
      style={[
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        danger && styles.buttonDanger,
        style,
      ]}
      onPress={onPress}
    >
      <Text
        style={[
          styles.label,
          variant === 'secondary' && styles.labelSecondary,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: Palette.green,
    borderRadius: 16,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  buttonSecondary: {
    backgroundColor: Palette.card,
    borderWidth: 1,
    borderColor: Palette.green,
  },
  buttonDanger: {
    backgroundColor: Palette.danger,
  },
  label: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  labelSecondary: {
    color: Palette.greenDark,
  },
});
