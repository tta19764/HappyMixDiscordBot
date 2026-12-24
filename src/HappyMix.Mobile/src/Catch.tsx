import { Component, type ReactElement, type ReactNode } from 'react';
import { useText } from './server';
import { Button, Card, Screen, Txt } from './ui';

/** Keeps the app open when a screen fails: without it Android closes the whole app. */
export class Catch extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};
  static getDerivedStateFromError = (error: unknown) => ({ error: error ?? new Error() });
  render() {
    return this.state.error === undefined ? (
      this.props.children
    ) : (
      <Failed error={this.state.error} again={() => this.setState({ error: undefined })} />
    );
  }
}

function Failed({ error, again }: { error: unknown; again: () => void }) {
  const t = useText();
  return (
    <Screen>
      <Card style={{ gap: 12 }}>
        <Txt bold>{t('Error_Block')}</Txt>
        <Txt size="small" tone="muted" selectable>
          {String(error)}
        </Txt>
        <Button onPress={again}>{t('Error_Retry')}</Button>
      </Card>
    </Screen>
  );
}

/** For a navigator: each of its screens fails alone. */
export const caught = ({ children }: { children: ReactElement }) => <Catch>{children}</Catch>;
