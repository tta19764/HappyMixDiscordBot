import { Link } from '@tanstack/react-router';
import type { ComponentProps } from 'react';
import { routeOf } from '@/lib/address';

/** A link by address: within the new site without loading the page, and a normal one for the pages that haven't moved. */
export function AppLink({ href = '', ...props }: ComponentProps<'a'>) {
  const route = routeOf(href);
  if (!route) return <a href={href} {...props} />;
  const { ref: _, ...rest } = props;
  // The address comes from data, so its route isn't known when compiling.
  // Only the page itself is the current one; the router would also mark every page above it.
  return <Link to={route.to as '/'} search={route.search as never} activeOptions={{ exact: true }} {...rest} />;
}
