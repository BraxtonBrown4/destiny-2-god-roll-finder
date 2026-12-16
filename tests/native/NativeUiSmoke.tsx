import { useState } from 'react';

import { ActionButton } from '../../src/components/ActionButton';
import { Feedback } from '../../src/components/Feedback';
import { Screen } from '../../src/components/Screen';
import { TextField } from '../../src/components/TextField';
import { DARK_THEME, LIGHT_THEME, ThemeProvider } from '../../src/components/theme';

export default function NativeUiSmoke() {
  const [name, setName] = useState('');
  const [hasRetried, setHasRetried] = useState(false);
  const [isLight, setIsLight] = useState(false);
  return (
    <ThemeProvider value={isLight ? LIGHT_THEME : DARK_THEME}>
      <Screen>
        <TextField label="Name" value={name} onChangeText={setName} />
        <ActionButton label="Clear name" disabled={!name} onPress={() => setName('')} />
        <Feedback kind="loading" message="Loading items" />
        {hasRetried ? (
          <Feedback kind="empty" message="No items found" />
        ) : (
          <Feedback kind="error" message="Unable to connect." onRetry={() => setHasRetried(true)} />
        )}
        {hasRetried && !isLight && (
          <ActionButton
            label="Preview light palette"
            onPress={() => {
              setHasRetried(false);
              setIsLight(true);
            }}
          />
        )}
      </Screen>
    </ThemeProvider>
  );
}
