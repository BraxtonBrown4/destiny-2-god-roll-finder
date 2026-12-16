import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from './ActionButton';
import { COLORS } from './colors';

type FeedbackProps = { message: string } & (
  { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; onRetry?: () => void }
);

/** Use loading for indeterminate waits. Callers supply user-facing copy and own recovery. */
export function Feedback(props: FeedbackProps) {
  const { kind, message } = props;
  if (kind === 'loading')
    return (
      <View
        accessible
        accessibilityLabel={message}
        accessibilityRole="progressbar"
        accessibilityState={{ busy: true }}
        style={styles.group}
      >
        <ActivityIndicator accessible={false} color={COLORS.action} />
        <Text style={styles.message}>{message}</Text>
      </View>
    );
  if (kind === 'empty') return <Text style={styles.message}>{message}</Text>;
  return (
    <View style={styles.group}>
      <Text accessibilityRole="alert" style={[styles.message, styles.error]}>
        Error: {message}
      </Text>
      {props.onRetry && <ActionButton label="Retry" onPress={props.onRetry} />}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 12 },
  message: { textAlign: 'center', color: COLORS.text, fontSize: 17 },
  error: { color: COLORS.error },
});
