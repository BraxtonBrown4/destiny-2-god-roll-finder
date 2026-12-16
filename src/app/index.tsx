import { StyleSheet, Text } from 'react-native';

import { useTheme } from '../components/theme';
import { Screen } from '../components/Screen';

export default function HomeScreen() {
  const theme = useTheme();
  return (
    <Screen>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        God Roll Finder
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { textAlign: 'center', fontSize: 24, fontWeight: 'bold' },
});
