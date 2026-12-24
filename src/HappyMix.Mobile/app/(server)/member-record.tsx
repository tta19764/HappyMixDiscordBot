import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Record } from '../../src/admin/Record';
import { useServer } from '../../src/server';
import { BackButton, Loaded, Screen } from '../../src/ui';

/** Everything kept about one member, for finding out why something doesn't show. */
export default function MemberRecord() {
  const { queries } = useServer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery(queries.memberRecord(id));
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/members-admin" />
      <Loaded query={query}>{(record) => <Record key={record.userId} record={record} />}</Loaded>
    </Screen>
  );
}
