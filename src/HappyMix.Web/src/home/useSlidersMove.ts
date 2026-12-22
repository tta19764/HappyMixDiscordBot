import { useQuery } from '@tanstack/react-query';
import { useServer } from '@/shell/ServerContext';

/** The member's choice in Edit Home. */
export const useSlidersMove = () => useQuery(useServer().queries.layout).data?.slidersMove ?? false;
