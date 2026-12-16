import { Pressable, StyleSheet, Text } from 'react-native';
import { COLORS } from './colors';

interface ActionButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export function ActionButton({ label, onPress, disabled = false }: ActionButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    backgroundColor: COLORS.action,
    minHeight: 48,
    justifyContent: 'center',
    padding: 12,
    borderRadius: 10,
  },
  pressed: { backgroundColor: COLORS.pressed },
  disabled: { backgroundColor: COLORS.disabled },
  label: { color: COLORS.onAction, fontSize: 17, fontWeight: '600', textAlign: 'center' },
});
