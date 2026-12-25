import { useQuery } from '@tanstack/react-query';
import type { AreaKey, Page } from './nav';
import { useServer } from './ServerContext';

/** The numbers next to the menu's areas and pages. */
export function useCounts() {
  const { queries } = useServer();
  const { data } = useQuery(queries.navigation);
  const { data: needs } = useQuery(queries.needs);
  const ofPage = ({ icon }: Page) =>
    icon === 'events' || icon === 'votes' ? (needs?.[iconNeeds[icon]].length ?? 0) : 0;
  return {
    coins: data?.coins ?? null,
    events: needs?.invitations.length ?? 0,
    votes: needs?.votes.length ?? 0,
    of: (area: AreaKey) => (data && (area === 'plan' || area === 'groups' || area === 'admin') ? data[area] : 0),
    ofPage,
    /** What waits on one page, for places that show pages without their areas. */
    waitingOn: (page: Page) =>
      page.icon === 'groups' ? (data?.groups ?? 0) : page.icon === 'newcomer' ? (data?.admin ?? 0) : ofPage(page),
  };
}

const iconNeeds = { events: 'invitations', votes: 'votes' } as const;
