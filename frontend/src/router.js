// A tiny hash router. Hash routes keep every URL relative, so the built site works
// from a domain root or a sub-path on any static host.
import { useEffect, useState } from 'react';

const read = () => {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  return { path: path.replace(/\/+$/, '') || '/', query: new URLSearchParams(query) };
};

export function navigate(to, { replace = false } = {}) {
  const target = `#${to}`;
  if (replace) window.location.replace(target);
  else window.location.hash = to;
}

export function useRoute() {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

// match('/app/checks/:id', '/app/checks/12') -> { id: '12' } or null
export function match(pattern, path) {
  const a = pattern.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export const href = (to) => `#${to}`;
