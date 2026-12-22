import { useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { AppLink } from '@/components/AppLink';
import { cn } from '@/lib/cn';
import { homeHref } from './nav';
import { useServer } from './ServerContext';

interface NavLinkProps {
  href: string;
  className?: string;
  activeClassName?: string;
  onClick?: () => void;
  children: ReactNode;
}

/** Whether a page of the menu, or a page under it, is open. */
export function useIsOpen() {
  const { server } = useServer();
  const { pathname } = useLocation();
  const here = `/app${pathname.replace(/\/$/, '')}`;
  // Home and one's profile hold other pages of the menu.
  const holds = [homeHref(server.id), `${homeHref(server.id)}/me`];
  return (href: string) =>
    here === href || here === `${href}/watchlist` || (!holds.includes(href) && here.startsWith(`${href}/`));
}

/** A link of the menu that is marked while its page is open. */
export function NavLink({ href, className, activeClassName, onClick, children }: NavLinkProps) {
  const open = useIsOpen()(href);
  return (
    <AppLink
      href={href}
      aria-current={open ? 'page' : undefined}
      className={cn(className, open && activeClassName)}
      onClick={onClick}
    >
      {children}
    </AppLink>
  );
}
