import React from 'react';
import { useStore } from '../context/StoreContext';
import { routeToPath } from '../shared/routes';
import type { AppRoute } from '../types/store';

export interface AppLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: AppRoute;
  replace?: boolean;
  onNavigate?: () => void;
}

/**
 * Crawlable HTML anchor link wired into SPA History routing.
 * Exposes a real href for Googlebot, copy-link, and open-in-new-tab while
 * performing smooth client-side navigation on unmodified left-clicks.
 */
export const AppLink: React.FC<AppLinkProps> = ({
  to,
  replace,
  onNavigate,
  onClick,
  children,
  ...rest
}) => {
  const { navigate } = useStore();
  const href = routeToPath(to);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    // Allow native browser behavior for new tab/window/modified clicks or non-left clicks
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === '_blank') {
      return;
    }
    e.preventDefault();
    onNavigate?.();
    navigate(to, { replace });
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
