import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { COLORS } from './colors';

/** Scrollable page for short content and forms. Lists should own their scroll container. */
export function Screen({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View style={[styles.content, { paddingHorizontal: width >= 600 ? 32 : 16 }]}>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.background },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 704,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 20,
  },
});
