import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from './ActionButton';
import { useTheme } from '../theme/theme';

type FeedbackProps = { message: string } & (
  { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; onRetry?: () => void }
);

/** Use loading for indeterminate waits. Callers supply user-facing copy and own recovery. */
export function Feedback(props: FeedbackProps) {
  const theme = useTheme();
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
        <ActivityIndicator accessible={false} color={theme.action} />
        <Text style={[styles.message, { color: theme.text }]}>{message}</Text>
      </View>
    );
  if (kind === 'empty')
    return <Text style={[styles.message, { color: theme.text }]}>{message}</Text>;
  return (
    <View style={styles.group}>
      <Text accessibilityRole="alert" style={[styles.message, { color: theme.error }]}>
        Error: {message}
      </Text>
      {props.onRetry && <ActionButton label="Retry" onPress={props.onRetry} />}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 12 },
  message: { textAlign: 'center', fontSize: 17 },
});
