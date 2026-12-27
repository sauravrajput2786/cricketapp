import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';

// Enough to fill the feed, and to hold a full innings with its extras, which the player stats need.
const firstLoad = (maxOvers) => Math.max(80, maxOvers * 9);
const SILENCE_MS = 12_000; // a ball comes every few seconds, so silence means the connection is dead. Paused matches send a heartbeat.

/**
 * Loads the match, then follows it live. After a lost connection it asks for every ball
 * after the last one it saw. `onEvent` gets all messages that are not balls or commentary.
 * `onMissing` is called when there is no such match, or the admin deletes it.
 */
export function useMatch(matchId, onEvent, onMissing) {
  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState(null);
  const [received, setBalls] = useState([]);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState('connecting');
  const [connects, setConnects] = useState(0); // goes up on each connect, so lists know to refresh
  const [attempt, setAttempt] = useState(0);
  const handler = useRef(onEvent);
  const missing = useRef(onMissing);
  useEffect(() => {
    handler.current = onEvent;
    missing.current = onMissing;
  });

  useEffect(() => {
    let closed = false;
    let ws;
    let lastSeq = 0;
    let tries = 0;
    let retryTimer;
    let silenceTimer;
    let flushTimer;
    let waiting = [];
    let keep = 200;

    /** Returns this match, or nothing if it is gone. */
    function takeList(list) {
      if (closed) return;
      const found = list.find((m) => m.id === matchId);
      setMatches(list);
      if (!found) return void missing.current?.();
      keep = firstLoad(found.maxOvers) + 120;
      setMatch(found);
      return found;
    }

    // Replays can bring many balls at once, so update the screen in small groups.
    function flush() {
      flushTimer = null;
      const messages = waiting;
      waiting = [];
      setBalls((old) => {
        const next = [...old];
        for (const message of messages) {
          if (message.type === 'ball') next.push(message);
          else {
            const i = next.findIndex((b) => b.seq === message.ballSeq);
            if (i >= 0) next[i] = { ...next[i], commentary: message.text };
          }
        }
        return next.slice(-keep);
      });
    }

    function onMessage({ data }) {
      watchSilence();
      const message = JSON.parse(data);
      if (message.type === 'ball') {
        if (message.seq <= lastSeq) return;
        lastSeq = message.seq;
      } else if (message.type === 'matches') {
        takeList(message.matches);
        return;
      } else if (message.type !== 'commentary') {
        handler.current(message);
        return;
      }
      waiting.push(message);
      flushTimer ??= setTimeout(flush, 40);
    }

    function watchSilence() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(reconnect, SILENCE_MS);
    }

    function connect() {
      clearTimeout(retryTimer);
      // Pick up changes made while away, such as a match that ended or was deleted.
      if (tries) api('/matches').then((data) => takeList(data.matches)).catch(() => {});
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${scheme}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeq}`);
      ws.onopen = () => {
        tries = 0;
        setConnection('live');
        setConnects((n) => n + 1);
        watchSilence();
      };
      ws.onmessage = onMessage;
      ws.onclose = reconnect;
    }

    function drop() {
      if (!ws) return;
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
    }

    function reconnect() {
      if (closed) return;
      drop();
      clearTimeout(silenceTimer);
      clearTimeout(retryTimer);
      setConnection('reconnecting');
      // Wait longer each time, with some randomness so fans don't all return at the same moment.
      const delay = Math.min(1000 * 2 ** tries, 10_000) * (0.5 + Math.random() / 2);
      tries += 1;
      retryTimer = setTimeout(connect, delay);
    }

    function onOnline() {
      tries = 1;
      drop();
      connect();
    }
    let started = false;

    api('/matches')
      .then((data) => {
        const found = takeList(data.matches);
        if (!found) return;
        lastSeq = Math.max(0, found.lastSeq - firstLoad(found.maxOvers));
        started = true;
        window.addEventListener('online', onOnline);
        connect();
      })
      .catch((err) => !closed && !started && setError(err.message));

    return () => {
      closed = true;
      window.removeEventListener('online', onOnline);
      clearTimeout(retryTimer);
      clearTimeout(silenceTimer);
      clearTimeout(flushTimer);
      drop();
    };
  }, [matchId, attempt]);

  const retry = useCallback(() => {
    setError('');
    setBalls([]);
    setAttempt((n) => n + 1);
  }, []);

  // Without the balls the admin took back.
  const undone = match?.undone;
  const balls = useMemo(() => (undone?.length ? received.filter((b) => !undone.includes(b.seq)) : received), [received, undone]);
  const last = balls.at(-1);
  return {
    match,
    matches,
    balls,
    last,
    score: last?.score ?? match?.score,
    nextOver: match?.status === 'finished' ? null : last ? last.nextOver : match?.nextOver,
    error,
    connection,
    connects,
    retry,
  };
}
