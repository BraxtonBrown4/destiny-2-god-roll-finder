import { StyleSheet, Text } from 'react-native';

import { COLORS } from '../components/colors';
import { Screen } from '../components/Screen';

export default function HomeScreen() {
  return (
    <Screen>
      <Text accessibilityRole="header" style={styles.title}>
        God Roll Finder
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.text, textAlign: 'center', fontSize: 24, fontWeight: 'bold' },
});
