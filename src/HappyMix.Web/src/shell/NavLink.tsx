import { Link, useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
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

/** A link inside the new site, or a normal one for pages that are still in the current site. */
export function NavLink({ href, className, activeClassName, onClick, children }: NavLinkProps) {
  const { server } = useServer();
  const { pathname } = useLocation();
  if (href !== homeHref(server.id))
    return (
      <a href={href} className={className} onClick={onClick}>
        {children}
      </a>
    );
  const active = pathname.replace(/\/$/, '') === `/servers/${server.id}`;
  return (
    <Link
      to="/servers/$serverId"
      params={{ serverId: server.id }}
      className={cn(className, active && activeClassName)}
      onClick={onClick}
    >
      {children}
    </Link>
  );
}
