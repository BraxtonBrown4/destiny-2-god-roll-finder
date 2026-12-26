import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme/theme';

interface ActionButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

export function ActionButton({ label, onPress, disabled = false }: ActionButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? theme.pressed : theme.action },
        disabled && { backgroundColor: theme.disabled },
      ]}
    >
      <Text style={[styles.label, { color: theme.onAction }]}>{label}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    justifyContent: 'center',
    padding: 12,
    borderRadius: 10,
  },
  label: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
});
