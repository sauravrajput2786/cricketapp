import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Button, Card, ErrorText } from './ui.jsx';

const IDEAS = ['Who is the top scorer?', 'What is the run rate?', 'Who got out last?', 'Who has the most wickets?'];
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
const canSpeak = 'speechSynthesis' in window;

export default function AskTab() {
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
      const { answer } = await api('/matches/demo/ask', { method: 'POST', body: { question: text } });
      setLog((old) => [{ id: Date.now(), question: text, answer }, ...old]);
      setQuestion('');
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

  return (
    <Card id="ask" title="Ask the match">
      <p className="mb-3 text-stone-600">Answers come only from the balls bowled in this match.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="grid grid-cols-1 gap-3"
      >
        <div className="flex gap-2">
          <input
            aria-label="Your question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            placeholder={listening ? 'Listening…' : 'Who is the top scorer?'}
            autoComplete="off"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-stone-400 px-3"
          />
          <Button type="submit" disabled={busy}>{busy ? 'Asking…' : 'Ask'}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {Recognition && (
            <Button quiet aria-pressed={listening} onClick={listen}>
              {listening ? 'Stop listening' : 'Ask by voice'}
            </Button>
          )}
          {canSpeak && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} className="size-5 accent-emerald-800" />
              Read answers aloud
            </label>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </form>
      <div role="log" aria-label="Answers" className="mt-3 grid gap-3">
        {log.map((item) => (
          <div key={item.id} className="rounded-lg bg-stone-100 p-3">
            <p className="text-sm text-stone-600">{item.question}</p>
            <p className="font-medium">{item.answer}</p>
          </div>
        ))}
      </div>
      {log.length === 0 && (
        <ul className="flex flex-wrap gap-2">
          {IDEAS.map((idea) => (
            <li key={idea}>
              <button type="button" disabled={busy} onClick={() => ask(idea)} className="min-h-11 rounded-lg bg-stone-100 px-3 text-left text-sm hover:bg-stone-200">
                {idea}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
