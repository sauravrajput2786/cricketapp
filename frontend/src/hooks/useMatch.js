import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const MATCH_ID = 'demo';
const FIRST_LOAD_BALLS = 80; // enough to fill the feed
const KEEP_BALLS = 200;
const SILENCE_MS = 12_000; // a ball comes every few seconds, so silence means the connection is dead

/**
 * Loads the match, then follows it live. After a lost connection it asks for every ball
 * after the last one it saw. `onEvent` gets all messages that are not balls or commentary.
 */
export function useMatch(onEvent) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState('connecting');
  const [connects, setConnects] = useState(0); // goes up on each connect, so lists know to refresh
  const [attempt, setAttempt] = useState(0);
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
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
        return next.slice(-KEEP_BALLS);
      });
    }

    function onMessage({ data }) {
      watchSilence();
      const message = JSON.parse(data);
      if (message.type === 'ball') {
        if (message.seq <= lastSeq) return;
        lastSeq = message.seq;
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
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${scheme}://${location.host}/ws?matchId=${MATCH_ID}&since=${lastSeq}`);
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
      tries = 0;
      drop();
      connect();
    }
    let started = false;

    api('/matches')
      .then(({ matches }) => {
        if (closed) return;
        const found = matches.find((m) => m.id === MATCH_ID);
        if (!found) throw new Error('No live match right now.');
        setMatch(found);
        lastSeq = Math.max(0, found.lastSeq - FIRST_LOAD_BALLS);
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
  }, [attempt]);

  const retry = useCallback(() => {
    setError('');
    setBalls([]);
    setAttempt((n) => n + 1);
  }, []);

  const last = balls.at(-1);
  return {
    match,
    balls,
    last,
    score: last?.score ?? match?.score,
    nextOver: last?.nextOver ?? match?.nextOver,
    error,
    connection,
    connects,
    retry,
  };
}
