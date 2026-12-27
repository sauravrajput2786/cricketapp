import { useEffect, useState } from 'react';

const query = matchMedia('(min-width: 64rem)');

/** True on screens wide enough for the side column. */
export function useWide() {
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}
