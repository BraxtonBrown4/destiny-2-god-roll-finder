import { StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS } from './colors';

interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}

export function TextField({ label, value, onChangeText }: TextFieldProps) {
  return (
    <View style={styles.group}>
      <Text accessible={false} style={styles.label}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        style={styles.field}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 6 },
  label: { color: COLORS.text, fontSize: 16, fontWeight: '600' },
  field: {
    color: COLORS.text,
    fontSize: 17,
    borderWidth: 1,
    borderColor: COLORS.disabled,
    borderRadius: 10,
    minHeight: 48,
    padding: 12,
  },
});
