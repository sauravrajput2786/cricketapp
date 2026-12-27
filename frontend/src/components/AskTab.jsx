import { Bot, Mic, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Button, Card, ErrorText, inputLook } from './ui.jsx';

const IDEAS = ['Who is the top scorer?', 'What is the run rate?', 'Who got out last?', 'Who has the most wickets?'];
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
const canSpeak = 'speechSynthesis' in window;

/** `compact` is the side column version: no voice, and only the latest answer. */
export default function AskTab({ matchId, compact }) {
  const [question, setQuestion] = useState('');
  const [log, setLog] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const mic = useRef(null);

  useEffect(
    () => () => {
      mic.current?.abort();
      if (canSpeak) speechSynthesis.cancel();
    },
    [],
  );

  async function ask(text, spoken = false) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { answer } = await api(`/matches/${matchId}/ask`, { method: 'POST', body: { question: text } });
      setLog((old) => [{ id: Date.now(), question: text, answer }, ...old]);
      setQuestion((now) => (now === text ? '' : now)); // keep anything typed while waiting
      if (canSpeak && (readAloud || spoken)) {
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  function listen() {
    if (listening) return mic.current.stop();
    const recognition = new Recognition();
    mic.current = recognition;
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => {
      const heard = event.results[0][0].transcript;
      setQuestion(heard);
      ask(heard, true); // asked by voice, so answer by voice
    };
    recognition.onerror = ({ error: reason }) => {
      if (reason === 'aborted') return;
      setError(reason === 'not-allowed' ? 'Allow the microphone to ask by voice.' : "Sorry, I didn't catch that. Try again.");
    };
    recognition.onend = () => setListening(false);
    setError('');
    setListening(true);
    recognition.start();
  }

  const answers = compact ? log.slice(0, 1) : log;
  return (
    <Card id="ask" tone="purple" title="Ask the Match AI" icon={<Bot aria-hidden="true" className="size-8" />}>
      <p className="mb-3 text-violet-100">Answers come only from the balls bowled in this match.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="grid grid-cols-1 gap-3"
      >
        <div className="flex gap-2 rounded-2xl bg-white p-1.5">
          <input
            aria-label="Your question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            placeholder={listening ? 'Listening…' : compact ? 'Ask a question…' : 'e.g. Who is the top scorer?'}
            autoComplete="off"
            className={`${inputLook} border-transparent`}
          />
          <Button look="purple" type="submit" disabled={busy} aria-label="Ask">
            <Send aria-hidden="true" className="size-5" />
          </Button>
        </div>
        {!compact && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {Recognition && (
              <Button look="quiet" aria-pressed={listening} onClick={listen}>
                <Mic aria-hidden="true" className="size-5" />
                {listening ? 'Stop listening' : 'Ask by voice'}
              </Button>
            )}
            {canSpeak && (
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} className="size-5 accent-violet-300" />
                Read answers aloud
              </label>
            )}
          </div>
        )}
        <ErrorText dark>{error}</ErrorText>
      </form>
      <div role="log" aria-label="Answers" className="mt-3 grid gap-3 empty:hidden">
        {busy && <p className="text-violet-100">Checking the scorecard…</p>}
        {answers.map((item) => (
          <div key={item.id} className="rounded-xl bg-white/15 p-3">
            <p className="text-sm text-violet-100">{item.question}</p>
            <p className="font-semibold">{item.answer}</p>
          </div>
        ))}
      </div>
      {!compact && log.length === 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {IDEAS.map((idea) => (
            <li key={idea}>
              <button type="button" disabled={busy} onClick={() => ask(idea)} className="min-h-11 rounded-xl bg-white/15 px-3 text-left text-sm font-medium hover:bg-white/25">
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
