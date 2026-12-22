// The mic button. It records in the page and the local server transcribes with Whisper, so the
// audio never leaves the computer. Where that is not set up, it falls back to the browser's
// own speech recognition if there is one, and otherwise the button is not shown.
import { useEffect, useRef, useState } from 'react';
import { getLang, t } from './i18n';

type Engine = 'whisper' | 'browser' | 'none';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}
const browserRecognition = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

// Asked once per page load; every mic button shares the answer.
let enginePromise: Promise<Engine> | null = null;
function findEngine(): Promise<Engine> {
  enginePromise ??= fetch('/api/transcribe')
    .then((response) => (response.ok ? response.json() : { available: false }))
    .catch(() => ({ available: false }))
    .then((status: { available?: boolean }) =>
      status.available && navigator.mediaDevices && 'MediaRecorder' in window ? 'whisper' : browserRecognition() ? 'browser' : 'none',
    );
  return enginePromise;
}

export function Mic({ onText }: { onText: (text: string) => void }) {
  const [engine, setEngine] = useState<Engine>('none');
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle');
  const [problem, setProblem] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const send = useRef(onText);
  send.current = onText;

  useEffect(() => {
    let alive = true;
    void findEngine().then((found) => alive && setEngine(found));
    return () => {
      alive = false;
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
      recognition.current?.stop();
    };
  }, []);

  if (engine === 'none') return null;

  const startWhisper = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setProblem(t('The microphone is blocked. Allow it for this page in the browser.'));
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    recorder.current = rec;
    rec.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      setState('working');
      try {
        const response = await fetch('/api/transcribe', { method: 'POST', body: new Blob(chunks, { type: rec.mimeType }) });
        const answer = (await response.json()) as { text?: string; error?: string };
        if (!response.ok) setProblem(t('That could not be transcribed. Try again.'));
        else if (answer.text?.trim()) send.current(answer.text.trim());
        else setProblem(t('No speech was heard.'));
      } catch {
        setProblem(t('That could not be transcribed. Try again.'));
      }
      setState('idle');
    };
    rec.start();
    setState('recording');
  };

  const startBrowser = () => {
    const Recognizer = browserRecognition()!;
    const rec = new Recognizer();
    recognition.current = rec;
    rec.lang = getLang() === 'ro' ? 'ro-RO' : 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) send.current(event.results[i][0].transcript.trim());
      }
    };
    rec.onerror = () => setProblem(t('The microphone is blocked. Allow it for this page in the browser.'));
    rec.onend = () => {
      recognition.current = null;
      setState('idle');
    };
    rec.start();
    setState('recording');
  };

  const toggle = () => {
    setProblem('');
    if (state === 'recording') {
      recorder.current?.stop();
      recognition.current?.stop();
    } else if (state === 'idle') {
      void (engine === 'whisper' ? startWhisper() : startBrowser());
    }
  };

  const label = state === 'recording' ? t('Stop and write it down') : state === 'working' ? t('Writing it down…') : t('Dictate');
  return (
    <span className="mic-wrap">
      {problem && <span className="mic-problem">{problem}</span>}
      <button
        type="button"
        className={`mic is-${state}`}
        aria-label={label}
        title={engine === 'browser' && state === 'idle' ? t('Dictate (uses the browser’s speech recognition)') : label}
        aria-pressed={state === 'recording'}
        disabled={state === 'working'}
        // Keep the text box focused, so its draft is not saved and replaced mid-dictation.
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
        {state !== 'idle' && <span>{state === 'recording' ? t('Stop') : t('Writing…')}</span>}
      </button>
    </span>
  );
}

/** Adds dictated words to what is already in a box. */
export const addDictation = (current: string, text: string) => (current.trim() ? `${current.replace(/\s+$/, '')} ${text}` : text);
