/**
 * SLDM Kanban — Lightweight History API Router Hook (Pure React.js)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

function readWindowLocation() {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export function useRouter() {
  const [locationState, setLocationState] = useState(readWindowLocation);

  useEffect(() => {
    const handlePopState = () => {
      setLocationState(readWindowLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to, options = {}) => {
    const replace = Boolean(options.replace);
    const targetUrl = new URL(to, window.location.origin);
    const nextPathWithSearch = `${targetUrl.pathname}${targetUrl.search}`;
    const currentPathWithSearch = `${window.location.pathname}${window.location.search}`;

    if (nextPathWithSearch === currentPathWithSearch) {
      return;
    }

    if (replace) {
      window.history.replaceState(null, '', nextPathWithSearch);
    } else {
      window.history.pushState(null, '', nextPathWithSearch);
    }

    setLocationState({
      pathname: targetUrl.pathname,
      search: targetUrl.search,
    });
  }, []);

  const searchParams = useMemo(
    () => new URLSearchParams(locationState.search),
    [locationState.search]
  );

  return {
    pathname: locationState.pathname,
    search: locationState.search,
    searchParams,
    navigate,
  };
}
