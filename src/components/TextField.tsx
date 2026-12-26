import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme/theme';

interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}

export function TextField({ label, value, onChangeText }: TextFieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <Text accessible={false} style={[styles.label, { color: theme.text }]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardAppearance={theme.appearance}
        selectionColor={theme.action}
        style={[styles.field, { color: theme.text, borderColor: theme.border }]}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { fontSize: 16, fontWeight: '600' },
  field: {
    fontSize: 17,
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 48,
    padding: 12,
  },
});
