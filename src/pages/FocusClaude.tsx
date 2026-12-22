// The parts of Focus where Claude and the user go back and forth: cleaning up a voiceover,
// Claude's notes on what it did, and a box to ask it something at any step.
import { useEffect, useRef, useState } from 'react';
import { AskClaude } from '../components';
import type { Idea } from '../data/types';
import { addDictation, Mic } from '../dictate';
import { fileUrl, type ProjectFile } from '../files';
import { t } from '../i18n';
import { fmtDate } from '../lib';
import { RUN_LINE, useQueue } from '../queue';

interface Word {
  i: number;
  w: string;
  s: number;
  e: number;
}
interface Heard {
  available?: boolean;
  source?: string;
  duration?: number;
  words?: Word[];
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Voiceover step: Whisper times every word, Claude proposes what to cut, the user approves. */
export function VoiceCleanup(props: {
  idea: Idea;
  files: ProjectFile[];
  update: (patch: Partial<Idea>) => void;
  ask: (verb: string) => string;
}) {
  const { idea, files, update, ask } = props;
  const queue = useQueue();
  const [heard, setHeard] = useState<Heard>({});
  const [busy, setBusy] = useState<'' | 'listening' | 'making'>('');
  const [problem, setProblem] = useState('');
  const [playing, setPlaying] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const stopAt = useRef(0);

  const takes = files.filter((file) => file.kind === 'voiceover' && !/^clean-\d+\.wav$/.test(file.name));
  const original = [...takes].sort((a, b) => b.modified.localeCompare(a.modified))[0];
  const plan = idea.voiceClean;
  const prompt = ask('Clean the voiceover of');
  const waiting = queue.pending.some((request) => request.prompt === prompt && !request.needsChat);

  useEffect(() => {
    let alive = true;
    fetch(`/api/voiceover/${encodeURIComponent(idea.id)}`)
      .then((response) => (response.ok ? response.json() : {}))
      .then((data: Heard) => alive && setHeard(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [idea.id, files, plan?.at]);

  if (!original) return null;

  const start = async () => {
    setProblem('');
    setBusy('listening');
    try {
      const response = await fetch(`/api/voiceover/${encodeURIComponent(idea.id)}/transcribe`, {
        method: 'POST',
        body: JSON.stringify({ file: original.name }),
      });
      if (!response.ok) throw new Error();
      queue.add(prompt);
      if (!queue.runsAlone(prompt)) void navigator.clipboard.writeText(RUN_LINE).catch(() => {});
    } catch {
      setProblem(t('The recording could not be transcribed. Try again.'));
    }
    setBusy('');
  };

  const make = async () => {
    setProblem('');
    setBusy('making');
    const response = await fetch(`/api/voiceover/${encodeURIComponent(idea.id)}/render`, { method: 'POST' }).catch(() => null);
    if (!response?.ok) setProblem(t('The clean voiceover could not be made. Try again.'));
    setBusy('');
  };

  const play = (index: number, from: number, to: number) => {
    const player = audio.current;
    if (!player) return;
    if (playing === index) {
      player.pause();
      return setPlaying(null);
    }
    stopAt.current = to;
    player.currentTime = Math.max(0, from - 0.05);
    void player.play();
    setPlaying(index);
  };

  const words = heard.words ?? [];
  const usable = plan && plan.source === heard.source && words.length > 0;
  const segments = usable ? plan.segments.filter((segment) => words[segment.from] && words[segment.to]) : [];
  const length = (list: typeof segments) => list.reduce((sum, segment) => sum + (words[segment.to].e - words[segment.from].s), 0);
  const cut = segments.filter((segment) => !segment.keep);

  return (
    <section className="vo-clean">
      <h2>{t('Mistakes in the recording?')}</h2>
      {!usable && (
        <>
          <p className="muted small">
            {heard.available === false
              ? t('Claude can cut the repeats, false starts and long pauses for you. That needs local transcription, which is not set up on this computer; the README says how under “Dictation”.')
              : t('Claude can cut the repeats, false starts and long pauses for you. It shows you every cut first, and your recording is never changed.')}
          </p>
          {heard.available !== false && (
            <div className="focus-ask">
              <button type="button" className="ask" disabled={busy !== '' || waiting} onClick={start}>
                {busy === 'listening'
                  ? t('Listening to the recording…')
                  : waiting
                    ? queue.runsAlone(prompt)
                      ? t('Claude is choosing the takes…')
                      : t('Queued. Paste in Claude')
                    : t('Clean it with Claude')}
              </button>
              <span className="muted small">{original.name}</span>
            </div>
          )}
        </>
      )}

      {usable && (
        <>
          {plan.note && <p className="claude-note">{plan.note}</p>}
          <p className="muted small">
            {t('Click a line to keep it or cut it. ▶ plays that part of your recording.')}{' '}
            {t('{kept} of {total} kept', { kept: clock(length(segments.filter((segment) => segment.keep))), total: clock(heard.duration ?? 0) })}
            {cut.length > 0 && ` · ${cut.length === 1 ? t('1 cut') : t('{count} cuts', { count: cut.length })}`}
          </p>
          <audio
            ref={audio}
            src={fileUrl(idea.id, 'voiceover', plan.source)}
            preload="metadata"
            onTimeUpdate={(event) => {
              if (playing !== null && event.currentTarget.currentTime >= stopAt.current) {
                event.currentTarget.pause();
                setPlaying(null);
              }
            }}
            onEnded={() => setPlaying(null)}
          />
          <ol className="vo-lines">
            {segments.map((segment, index) => (
              <li key={`${segment.from}-${segment.to}`} className={segment.keep ? undefined : 'is-cut'}>
                <button
                  type="button"
                  className="vo-play"
                  aria-label={t('Play this part')}
                  onClick={() => play(index, words[segment.from].s, words[segment.to].e + 0.1)}
                >
                  {playing === index ? '■' : '▶'}
                </button>
                <button
                  type="button"
                  className="vo-line"
                  aria-pressed={segment.keep}
                  title={segment.keep ? t('Click to cut this part') : t('Click to keep this part')}
                  onClick={() =>
                    update({
                      voiceClean: {
                        ...plan,
                        file: undefined,
                        segments: plan.segments.map((item) => (item === segment ? { ...item, keep: !item.keep } : item)),
                      },
                    })
                  }
                >
                  <span className="vo-time">{clock(words[segment.from].s)}</span>
                  <span className="vo-text">
                    {words
                      .slice(segment.from, segment.to + 1)
                      .map((word) => word.w)
                      .join(' ')}
                  </span>
                  {!segment.keep && <span className="vo-why">{segment.reason ?? t('cut')}</span>}
                </button>
              </li>
            ))}
          </ol>
          <div className="focus-ask">
            <button type="button" className="primary" disabled={busy !== ''} onClick={make}>
              {busy === 'making' ? t('Making it…') : plan.file ? t('Make it again') : t('Make the clean voiceover')}
            </button>
            <button type="button" className="link small" disabled={busy !== '' || waiting} onClick={start}>
              {busy === 'listening' ? t('Listening to the recording…') : waiting ? t('Claude is choosing the takes…') : t('Ask Claude again')}
            </button>
          </div>
          {plan.file && files.some((file) => file.kind === 'voiceover' && file.name === plan.file) && (
            <div className="vo-result">
              <p className="small">
                {t('Clean voiceover: {name}. The edit uses this one.', { name: plan.file })}
              </p>
              <audio controls preload="metadata" src={`${fileUrl(idea.id, 'voiceover', plan.file)}?v=${plan.at}`} />
            </div>
          )}
        </>
      )}
      {problem && <p className="error small">{problem}</p>}
    </section>
  );
}

/** Claude's notes on this piece, and a box to ask it something at the step the user is on. */
export function ClaudeSide(props: {
  idea: Idea;
  step: string;
  stepLabel: string;
  update: (patch: Partial<Idea>) => void;
  ask: (verb: string) => string;
}) {
  const { idea, step, stepLabel, update, ask } = props;
  const queue = useQueue();
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const thread = idea.thread ?? [];
  const notes = thread.filter((entry) => entry.from === 'claude');
  const latest = notes.at(-1);
  const lastIndex = latest ? thread.lastIndexOf(latest) : -1;
  // What the user sent after Claude's last note is still waiting for an answer.
  const unanswered = thread.slice(lastIndex + 1).filter((entry) => entry.from === 'you');
  const prompt = ask('Reply to my message about');

  const send = () => {
    const message = text.trim();
    if (!message) return;
    update({ thread: [...thread, { from: 'you' as const, step, text: message, at: new Date().toISOString() }].slice(-30) });
    queue.add(prompt);
    if (!queue.runsAlone(prompt)) void navigator.clipboard.writeText(RUN_LINE).catch(() => {});
    setText('');
  };

  const copyForChat = () => {
    const line = `I am working on my idea "${idea.title}" (card ${idea.id}) in the creator dashboard, at the ${step} step of Focus. ${text.trim()}`.trim();
    void navigator.clipboard.writeText(line).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <aside className="claude-side" aria-label={t('Claude on this piece')}>
      {latest && (
        <div className="claude-latest">
          <p className="label">
            {t('Claude')} · {fmtDate(latest.at)}
          </p>
          <p className="claude-note">{latest.text}</p>
          {notes.length > 1 && (
            <details>
              <summary>{t('Earlier notes ({count})', { count: notes.length - 1 })}</summary>
              {notes
                .slice(0, -1)
                .reverse()
                .map((entry) => (
                  <p key={entry.at} className="claude-note is-old">
                    {entry.text}
                  </p>
                ))}
            </details>
          )}
        </div>
      )}
      {unanswered.map((entry) => (
        <p key={entry.at} className="claude-yours">
          <span className="label">{t('You asked')}</span> {entry.text}
        </p>
      ))}
      <p className="label">{t('Stuck at this step? Ask Claude')}</p>
      <div className="with-mic">
        <textarea
          aria-label={t('Message for Claude about the {step} step', { step: stepLabel })}
          placeholder={t('Ask a question or say what you need. For example: is this hook too long? Why did you cut the second take?')}
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Mic onText={(spoken) => setText((current) => addDictation(current, spoken))} />
      </div>
      <div className="focus-ask">
        <button type="button" className="ask" disabled={!text.trim()} onClick={send}>
          {t('Send to Claude')}
        </button>
        <button type="button" className="link small" onClick={copyForChat}>
          {copied ? t('Copied. Paste it in your Claude chat') : t('Or continue in your Claude chat')}
        </button>
        {unanswered.length > 0 && <AskClaude prompt={prompt}>{t('Ask again')}</AskClaude>}
      </div>
      <p className="muted small">
        {t('The answer shows up here. For a longer back and forth, use the chat: the copied line tells Claude which piece and step you are on.')}
      </p>
    </aside>
  );
}
