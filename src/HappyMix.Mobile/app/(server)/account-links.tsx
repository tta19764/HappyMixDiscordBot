import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkAccounts } from '../../src/admin/LinkAccounts';
import { Head } from '../../src/admin/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import { BackButton, Button, Card, Empty, Loaded, PersonRow, Screen } from '../../src/ui';

/** Accounts of one person, linked by an administrator. */
export default function AccountLinks() {
  const t = useText();
  const colors = useColors();
  const { queries, format } = useServer();
  const { primary, alternate } = useLocalSearchParams<{ primary?: string; alternate?: string }>();
  const [linking, setLinking] = useState(!!primary && !!alternate);
  const query = useQuery(queries.accountLinks);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Head title={t('Page_LinkedAccounts')} lead={t('Lnk_Lead')} />
      {linking ? (
        <LinkAccounts first={{ primary, alternate }} close={() => setLinking(false)} />
      ) : (
        <Button icon="plus" kind="primary" onPress={() => setLinking(true)}>
          {t('Lnk_New')}
        </Button>
      )}
      <Loaded query={query}>
        {(families) =>
          families.length === 0 ? (
            <Empty title={t('Lnk_None')} body={t('Lnk_NoneBody')} />
          ) : (
            families.map((family) => (
              <Card key={family.primaryId} style={{ gap: 12 }}>
                <PersonRow id={family.primaryId} note={t('Lnk_Main')} />
                <View style={{ gap: 12, paddingLeft: 14, borderLeftWidth: 2, borderColor: colors.border }}>
                  {family.alternates.map((link) => (
                    <PersonRow
                      key={link.alternateId}
                      id={link.alternateId}
                      note={t('Rec_LinkedAt', format.date(link.linkedAt))}
                    />
                  ))}
                </View>
              </Card>
            ))
          )
        }
      </Loaded>
    </Screen>
  );
}
