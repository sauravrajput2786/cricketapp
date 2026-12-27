import { useEffect } from 'react';
import { BRAND } from '../brand.js';

const APP = BRAND.first + BRAND.second;

function titleFor(match, score) {
  if (!match || !score) return APP;
  if (match.status === 'upcoming') return `${match.name} | ${APP}`;
  if (score.result) return `${score.result} | ${APP}`;
  // The score comes first, because browser tabs cut off the end.
  return `${score.runs}/${score.wickets} (${score.overs}) ${score.team} | ${APP}`;
}

/** Shows the live score in the browser tab, so fans can follow it from another tab. */
export function useScoreTitle({ match, score }) {
  const title = titleFor(match, score);
  useEffect(() => {
    const before = document.title;
    return () => {
      document.title = before;
    };
  }, []);
  useEffect(() => {
    document.title = title;
  }, [title]);
}
