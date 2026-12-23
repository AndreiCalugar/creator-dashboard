// Focus: one piece of content, one step at a time, with everything else out of sight.
// Idea → script → voiceover → footage → Claude edits → refine → publish → cross-post.
import { useEffect, useRef, useState } from 'react';
import { AskClaude, Empty, PillarChip } from '../components';
import { useCollection } from '../data/store';
import type { Account, ContentKind, Format, Idea, IdeaStatus, Pillar, Platform, Post } from '../data/types';
import { fileUrl, fmtSize, useFiles, type FileKind, type ProjectFile } from '../files';
import { addDictation, Mic } from '../dictate';
import { t } from '../i18n';
import { daysAgo, uid } from '../lib';
import { PlatformIcon } from '../PlatformIcon';
import { PLATFORMS, platformInfo } from '../platforms';
import { AutoRunHint, QueueButton } from '../queue';
import { ClaudeSide, VoiceCleanup } from './FocusClaude';
import { postedOf, targetsOf } from './Pipeline';

const FOCUS_KEY = 'creator-dashboard:focus';

/** Opens a card in Focus from anywhere in the dashboard. */
export function openInFocus(id: string) {
  localStorage.setItem(FOCUS_KEY, id);
  window.location.hash = '#focus';
}

const KIND_LABEL: Record<ContentKind, string> = {
  reel: 'Reel / short video',
  carousel: 'Carousel',
  text: 'Text post',
  video: 'Long video',
};

const KIND_HINT: Record<ContentKind, string> = {
  reel: 'Vertical video with your voice over it',
  carousel: 'Slides people swipe through',
  text: 'Words only, written to be read',
  video: 'Horizontal, longer than a minute',
};

type Screen = 'platform' | 'kind' | 'idea';

const KINDS: Partial<Record<Platform, ContentKind[]>> = {
  instagram: ['reel', 'carousel'],
  tiktok: ['reel', 'carousel'],
  youtube: ['reel', 'video'],
  facebook: ['reel', 'text'],
  linkedin: ['text', 'carousel'],
  threads: ['text'],
  x: ['text'],
  substack: ['text'],
  bluesky: ['text'],
};

type StepId = 'hook' | 'script' | 'record' | 'footage' | 'edit' | 'publish' | 'crosspost';

const STEP_LABEL: Record<StepId, string> = {
  hook: 'Idea',
  script: 'Script',
  record: 'Voiceover',
  footage: 'Footage',
  edit: 'Edit',
  publish: 'Publish',
  crosspost: 'Cross-post',
};

/** Video pieces go through recording and editing; written pieces skip straight to publishing. */
const stepsFor = (kind?: ContentKind): StepId[] =>
  kind === 'text' || kind === 'carousel'
    ? ['hook', 'script', 'publish', 'crosspost']
    : ['hook', 'script', 'record', 'footage', 'edit', 'publish', 'crosspost'];

const STAGE_RANK: Record<IdeaStatus, number> = { inbox: 0, idea: 1, scripted: 2, filmed: 3, edited: 4, posted: 5 };

/** Where a card that was never opened in Focus should start. */
function stepFromStatus(idea: Idea): StepId {
  switch (idea.status) {
    case 'scripted':
      // A card can be marked scripted on the board while the script lives somewhere else.
      if (!idea.script?.trim()) return 'script';
      return 'script';
    case 'filmed':
      return 'edit';
    case 'edited':
      return 'publish';
    case 'posted':
      return 'crosspost';
    default:
      return idea.hook ? 'script' : 'hook';
  }
}

/** Text that saves when you leave the field, and follows the card when Claude changes it. */
function Field(props: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  /** Called on every keystroke, for live counts. */
  onDraft?: (value: string) => void;
}) {
  const { value, onSave, label, placeholder, multiline, className, onDraft } = props;
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  const common = {
    'aria-label': label,
    placeholder,
    className,
    value: draft,
    onFocus: () => setEditing(true),
    onBlur: () => {
      setEditing(false);
      if (draft !== value) onSave(draft);
    },
  };
  const onChange = (event: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    setDraft(event.target.value);
    onDraft?.(event.target.value);
  };
  if (!multiline) return <input {...common} onChange={onChange} />;
  // Dictated words are added to the end and saved at once.
  const dictated = (text: string) => {
    const next = addDictation(draft, text);
    setDraft(next);
    onDraft?.(next);
    onSave(next);
  };
  return (
    <div className="with-mic">
      <textarea {...common} onChange={onChange} />
      <Mic onText={dictated} />
    </div>
  );
}

/** Drop files or pick them. Uploads one after another and shows how far along it is. */
function DropZone(props: {
  kind: FileKind;
  accept: string;
  multiple?: boolean;
  hint: string;
  files: ProjectFile[];
  upload: (kind: FileKind, file: File, onProgress: (share: number) => void) => Promise<void>;
  remove: (kind: FileKind, name: string) => Promise<void>;
}) {
  const { kind, accept, multiple, hint, files, upload, remove } = props;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const mine = files.filter((file) => file.kind === kind);

  const send = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError('');
    const queue = multiple ? [...list] : [list[0]];
    for (const [index, file] of queue.entries()) {
      const label = queue.length > 1 ? t('{index} of {total}: {name}', { index: index + 1, total: queue.length, name: file.name }) : file.name;
      try {
        await upload(kind, file, (share) => setBusy(`${label} · ${Math.round(share * 100)}%`));
      } catch (e) {
        setError(t('{name} did not upload: {error}', { name: file.name, error: e instanceof Error ? e.message : String(e) }));
        break;
      }
    }
    setBusy('');
  };

  return (
    <div className="drop-wrap">
      <button
        type="button"
        className={over ? 'drop is-over' : 'drop'}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void send(event.dataTransfer.files);
        }}
      >
        <span className="drop-title">{busy ? t('Saving {file}', { file: busy }) : hint}</span>
        <span className="muted small">{busy ? t('Keep this page open until it finishes.') : t('or click to choose')}</span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          void send(event.target.files);
          event.target.value = '';
        }}
      />
      {error && <p className="error">{error}</p>}
      {mine.length > 0 && (
        <ul className="file-list">
          {mine.map((file) => (
            <li key={file.name}>
              <span className="grow">{file.name}</span>
              <span className="muted small">{fmtSize(file.size)}</span>
              <button
                type="button"
                className="queue-remove"
                aria-label={t('Remove {name}', { name: file.name })}
                onClick={() => void remove(kind, file.name)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PieceProps {
  idea: Idea;
  pillars: Pillar[];
  formats: Format[];
  connected: Platform[];
  posted: Platform[];
  update: (patch: Partial<Idea>) => void;
  onFinish: () => void;
}

function Piece({ idea, pillars, formats, connected, posted, update, onFinish }: PieceProps) {
  const { files, folder, upload, remove } = useFiles(idea.id);
  const steps = stepsFor(idea.kind);
  const saved = idea.focusStep as StepId | undefined;
  const step: StepId = saved && steps.includes(saved) ? saved : stepFromStatus(idea);
  const index = steps.indexOf(step);
  const format = formats.find((item) => item.id === idea.formatId);
  const pillar = pillars.find((item) => item.id === idea.pillarId);
  const targets = targetsOf(idea, pillars);
  const main = idea.mainPlatform ?? targets[0] ?? connected[0];
  const voiceover = files.filter((file) => file.kind === 'voiceover');
  const footage = files.filter((file) => file.kind === 'footage');
  // A cut is shown once Claude has recorded it on the card, which it does after the render is
  // finished. A file that is still being written would not play.
  const recorded = new Set((idea.cuts ?? []).map((cut) => cut.file));
  const cuts = files
    .filter((file) => file.kind === 'exports' && recorded.has(file.name))
    .sort((a, b) => b.modified.localeCompare(a.modified));
  const latest = cuts[0];
  const [typing, setTyping] = useState<string | null>(null);
  const words = (typing ?? idea.script ?? '').trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(1, Math.round(words / 2.5));
  const ask = (verb: string) => `${verb} my idea "${idea.title}" (card ${idea.id}) in the creator dashboard`;
  const raise = (to: IdeaStatus) => (STAGE_RANK[idea.status] < STAGE_RANK[to] ? { status: to } : {});

  const done: Record<StepId, boolean> = {
    hook: Boolean(idea.hook),
    script: Boolean(idea.script?.trim()),
    record: voiceover.length > 0,
    footage: footage.length > 0,
    edit: STAGE_RANK[idea.status] >= STAGE_RANK.edited,
    publish: main ? posted.includes(main) : false,
    crosspost: targets.length > 0 && targets.every((platform) => posted.includes(platform)),
  };

  const go = (to: StepId, patch: Partial<Idea> = {}) => update({ ...patch, focusStep: to });
  const next = () => {
    const patch: Partial<Idea> =
      step === 'script' && done.script
        ? raise('scripted')
        : step === 'footage' && done.footage
          ? raise('filmed')
          : {};
    if (index < steps.length - 1) go(steps[index + 1], patch);
  };
  const togglePosted = (platform: Platform) => {
    const current = idea.postedOn ?? [];
    update({ postedOn: current.includes(platform) ? current.filter((p) => p !== platform) : [...current, platform] });
  };

  const beats = format && (
    <aside className="beats">
      <p className="label">{t('Format')} · {format.name}</p>
      <p className="beats-hook">{format.hook}</p>
      <ol>
        {format.structure.map((beat) => (
          <li key={beat}>{beat}</li>
        ))}
      </ol>
    </aside>
  );

  return (
    <>
      <AutoRunHint />
      <ol className="focus-steps" aria-label={t('Steps')}>
        {steps.map((id, position) => (
          <li key={id}>
            <button
              type="button"
              className={id === step ? 'is-current' : done[id] ? 'is-done' : undefined}
              aria-current={id === step ? 'step' : undefined}
              onClick={() => go(id)}
            >
              <span className="focus-step-mark" aria-hidden="true">
                {done[id] && id !== step ? '✓' : position + 1}
              </span>
              {t(STEP_LABEL[id])}
            </button>
          </li>
        ))}
      </ol>

      <p className="focus-piece">
        {main && (
          <span className="find-icon" style={{ color: platformInfo(main).color }}>
            <PlatformIcon platform={main} />
          </span>
        )}
        {idea.kind ? t(KIND_LABEL[idea.kind]) : t('Piece')}
        <PillarChip pillar={pillar} />
      </p>

      {step === 'hook' && (
        <div className="focus-setup">
          <div>
            <span className="label">{t('Goes first on')}</span>
            <span className="choices" role="group" aria-label={t('Platform')}>
              {connected.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="choice"
                  aria-pressed={main === id}
                  onClick={() => {
                    const kinds = KINDS[id] ?? ['text'];
                    update({ mainPlatform: id, kind: idea.kind && kinds.includes(idea.kind) ? idea.kind : kinds[0] });
                  }}
                >
                  {platformInfo(id).label}
                </button>
              ))}
            </span>
          </div>
          {main && (KINDS[main] ?? []).length > 1 && (
            <div>
              <span className="label">{t('Kind')}</span>
              <span className="choices" role="group" aria-label={t('Kind of piece')}>
                {(KINDS[main] ?? []).map((kind) => (
                  <button key={kind} type="button" className="choice" aria-pressed={idea.kind === kind} onClick={() => update({ mainPlatform: main, kind })}>
                    {t(KIND_LABEL[kind])}
                  </button>
                ))}
              </span>
            </div>
          )}
          {pillars.length > 0 && (
            <div>
              <span className="label">{t('Pillar')}</span>
              <span className="choices" role="group" aria-label={t('Pillar')}>
                {pillars.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="choice"
                    aria-pressed={idea.pillarId === item.id}
                    onClick={() => update({ pillarId: idea.pillarId === item.id ? undefined : item.id })}
                  >
                    {item.name}
                  </button>
                ))}
              </span>
            </div>
          )}
        </div>
      )}

      {step === 'hook' && (
        <section className="focus-step">
          <h1>{t('What is it, in one line?')}</h1>
          <p className="muted">{t('The title is for you. The hook is the first thing the viewer hears or reads.')}</p>
          <Field label={t('Title')} placeholder={t('Working title')} className="focus-title" value={idea.title} onSave={(title) => update({ title: title.trim() || idea.title })} />
          <Field
            label={t('Hook')}
            placeholder={format?.hook ?? t('The opening line')}
            className="focus-hook"
            value={idea.hook ?? ''}
            onSave={(hook) => update({ hook: hook.trim() || undefined })}
          />
          {(idea.hookOptions?.length ?? 0) > 0 && (
            <div className="hook-options">
              <p className="label">{t('Suggested by Claude · click to use')}</p>
              {idea.hookOptions!.map((option) => (
                <button key={option} type="button" aria-pressed={idea.hook === option} onClick={() => update({ hook: option })}>
                  {option}
                </button>
              ))}
            </div>
          )}
          <div className="focus-ask">
            <AskClaude prompt={ask('Suggest hooks for')}>{t('Suggest hooks with Claude')}</AskClaude>
          </div>
          {beats}
        </section>
      )}

      {step === 'script' && (
        <section className="focus-step">
          <h1>{steps.includes('record') ? t('Write what you will say') : t('Write it')}</h1>
          <p className="muted">
            {idea.hook ? t('Opens with: “{hook}”', { hook: idea.hook }) : t('No hook yet. You can go back and set one.')}
          </p>
          <div className={beats ? 'focus-split' : undefined}>
            <div>
              <Field
                multiline
                label={t('Script')}
                placeholder={t('Write it the way you would say it out loud.')}
                className="focus-script"
                value={idea.script ?? ''}
                onDraft={setTyping}
                onSave={(script) => {
                  setTyping(null);
                  update({ script: script.trim() ? script : undefined });
                }}
              />
              <p className="muted small">
                {words === 1 ? t('1 word') : t('{count} words', { count: words })}
                {steps.includes('record') && words > 0 && ` · ${seconds === 1 ? t('about 1 second spoken') : t('about {seconds} seconds spoken', { seconds })}`}
              </p>
            </div>
            {beats}
          </div>
          <Field
            multiline
            label={t('Direction for Claude')}
            placeholder={t(
              'Tell Claude where to take it.\nFor example: make it funnier, shorter, start with the argument about the desk, end with a question.',
            )}
            className="focus-refine"
            value={idea.scriptBrief ?? ''}
            onSave={(scriptBrief) => update({ scriptBrief: scriptBrief.trim() ? scriptBrief : undefined })}
          />
          <div className="focus-ask">
            {!done.script ? (
              <AskClaude prompt={ask('Draft the script for')}>{t('Draft it with Claude')}</AskClaude>
            ) : idea.scriptBrief?.trim() ? (
              <AskClaude prompt={ask('Rework the script of')}>{t('Rework it with Claude')}</AskClaude>
            ) : (
              <AskClaude prompt={ask('Tighten the script of')}>{t('Tighten it with Claude')}</AskClaude>
            )}
            {idea.scriptPrev && idea.scriptPrev !== idea.script && (
              <button
                type="button"
                className="link small"
                onClick={() => update({ script: idea.scriptPrev, scriptPrev: idea.script })}
              >
                {t('Bring back the previous version')}
              </button>
            )}
          </div>
          <p className="muted small">
            {t('Leave the direction empty to only tighten: Claude cuts and reorders your own sentences.')}
          </p>
        </section>
      )}

      {step === 'record' && (
        <section className="focus-step">
          <h1>{t('Record the voiceover')}</h1>
          <p className="muted">{t('Read the script into your mic or phone, then drop the audio file here. One clean take is enough.')}</p>
          <p className="muted small">
            {t('Talking to the camera, or have a rough cut already? Skip this step and drop the video under Footage. Claude then cuts on the sound of the footage itself.')}
          </p>
          {idea.script ? <p className="prompter">{idea.script}</p> : <p className="empty">{t('No script yet. Go back one step to write it.')}</p>}
          <DropZone kind="voiceover" accept="audio/*,video/*,.m4a,.wav,.mp3,.mov" hint={t('Drop the voiceover here')} files={files} upload={upload} remove={remove} />
          <VoiceCleanup idea={idea} files={files} update={update} ask={ask} />
        </section>
      )}

      {step === 'footage' && (
        <section className="focus-step">
          <h1>{t('Drop the footage')}</h1>
          <p className="muted">
            {t('Every clip that could go in this piece, straight from the phone or camera. Nothing is changed: the originals stay as they are and Claude works on copies.')}
          </p>
          <DropZone kind="footage" accept="video/*,image/*,.mov,.mp4" multiple hint={t('Drop your clips here')} files={files} upload={upload} remove={remove} />
          {folder && (
            <p className="muted small">
              {t('Big shoot? You can also copy files straight into')} <code>{folder}/footage</code>.
            </p>
          )}
          <div className="footage-fetch">
            <h2>{t('Footage somewhere else?')}</h2>
            <p className="muted small">
              {t('Say where it is and which clips you want. Claude brings them into this piece: from Google Photos or iCloud in your own browser, from Google Drive, or from a folder on this computer. It tells you what it found and asks before it downloads.')}
            </p>
            <Field
              multiline
              label={t('Where the footage is')}
              value={idea.footageSource ?? ''}
              placeholder={t('For example: my Google Photos album “Sri Lanka”, only the clips from the first two days. Or a link, or a folder path.')}
              onSave={(value) => update({ footageSource: value })}
            />
            <div className="focus-ask">
              {idea.footageSource?.trim() && <AskClaude prompt={ask('Fetch the footage for')}>{t('Fetch it with Claude')}</AskClaude>}
              {done.footage && (
                <AskClaude prompt={ask('Scan the footage of')}>{idea.footageLog?.length ? t('Scan the footage again') : t('Scan the footage with Claude')}</AskClaude>
              )}
            </div>
          </div>
          {(idea.footageLog?.length ?? 0) > 0 && (
            <div className="footage-log">
              <p className="label">{t('What Claude sees in each clip')}</p>
              <ul>
                {idea.footageLog!.map((clip) => (
                  <li key={clip.file}>
                    <span className="footage-file">
                      {clip.file}
                      {clip.seconds ? ` · ${Math.round(clip.seconds)}s` : ''}
                    </span>
                    <span>{clip.shows}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {step === 'edit' && (
        <section className="focus-step">
          <h1>{latest ? t('Watch the cut') : t('Let Claude edit it')}</h1>
          {!latest && (
            <>
              <p className="muted">
                {done.record
                  ? footage.length === 1
                    ? t('Claude reads the script, listens to the voiceover, looks through 1 clip and puts a first cut together.')
                    : t('Claude reads the script, listens to the voiceover, looks through {count} clips and puts a first cut together.', { count: footage.length })
                  : footage.length === 1
                    ? t('No voiceover, so Claude cuts on the sound of your footage: it looks through 1 clip, keeps what matches the script and trims the rest.')
                    : t('No voiceover, so Claude cuts on the sound of your footage: it looks through {count} clips, keeps what matches the script and trims the rest.', { count: footage.length })}{' '}
                {t('The cut shows up here when it is rendered.')}
              </p>
              {!done.footage && (
                <p className="focus-warn">
                  {t('There is no footage yet. Add at least one clip first, or the cut has nothing to work with.')}
                </p>
              )}
              <div className="focus-ask">
                <AskClaude prompt={ask('Edit the piece for')}>{t('Edit it with Claude')}</AskClaude>
              </div>
            </>
          )}
          {latest && (
            <>
              <div className="cut">
                <video key={latest.name + latest.modified + latest.size} controls playsInline src={`${fileUrl(idea.id, 'exports', latest.name)}?v=${latest.size}`} />
                <div className="cut-side">
                  <p className="label">
                    {t('Cut {number}', { number: cuts.length })} · {latest.name}
                  </p>
                  {idea.cuts?.find((cut) => cut.file === latest.name)?.note && (
                    <p className="small">{idea.cuts.find((cut) => cut.file === latest.name)!.note}</p>
                  )}
                  <Field
                    multiline
                    label={t('What should change')}
                    placeholder={t('What should change?\nFor example: the cut at 0:12 is too late, use the mountain clip for the hook, captions are too small.')}
                    className="focus-refine"
                    value={idea.refine ?? ''}
                    onSave={(refine) => update({ refine: refine.trim() ? refine : undefined })}
                  />
                  <div className="cut-actions">
                    <AskClaude prompt={ask('Refine the edit of')}>{t('Refine with Claude')}</AskClaude>
                    <button type="button" className="primary" onClick={() => go('publish', raise('edited'))}>
                      {t('This cut is good')}
                    </button>
                  </div>
                  {cuts.length > 1 && (
                    <p className="muted small">
                      {t('Earlier cuts:')}{' '}
                      {cuts.slice(1).map((cut, position) => (
                        <span key={cut.name}>
                          {position > 0 && ', '}
                          <a href={fileUrl(idea.id, 'exports', cut.name)} target="_blank" rel="noreferrer">
                            {cut.name}
                          </a>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {step === 'publish' && (
        <section className="focus-step">
          <h1>{main ? t('Post it on {platform}', { platform: platformInfo(main).label }) : t('Post it')}</h1>
          <p className="muted">
            {t('Posting is yours to do, in the app. Come back and mark it here so the dashboard can pick up its numbers at the next sync.')}
          </p>
          {latest && (
            <p>
              <a href={fileUrl(idea.id, 'exports', latest.name)} download={latest.name}>
                {t('Download the final cut ({size})', { size: fmtSize(latest.size) })}
              </a>
            </p>
          )}
          {idea.hook && <p className="prompter prompter-short">{idea.hook}</p>}
          {main ? (
            <button
              type="button"
              className={posted.includes(main) ? 'posted-toggle is-on' : 'posted-toggle primary'}
              onClick={() => {
                if (posted.includes(main)) return togglePosted(main);
                update({ postedOn: [...(idea.postedOn ?? []), main], focusStep: 'crosspost', ...raise('posted') });
              }}
            >
              {posted.includes(main)
                ? t('Posted on {platform} ✓', { platform: platformInfo(main).label })
                : t('I posted it on {platform}', { platform: platformInfo(main).label })}
            </button>
          ) : (
            <p className="empty">{t('Connect an account on the Overview first.')}</p>
          )}
        </section>
      )}

      {step === 'crosspost' && (
        <section className="focus-step">
          <h1>{t('Where else does it go?')}</h1>
          <p className="muted">{t('Only now, with the piece done. Pick the platforms it should also go out on and tick each one as you post it.')}</p>
          <ul className="cross">
            {connected
              .filter((platform) => platform !== main)
              .map((platform) => {
                const info = platformInfo(platform);
                const wanted = targets.includes(platform);
                const isPosted = posted.includes(platform);
                return (
                  <li key={platform} className={wanted || isPosted ? undefined : 'is-off'}>
                    <span className="find-icon" style={{ color: info.color }}>
                      <PlatformIcon platform={platform} />
                    </span>
                    <span className="grow">{info.label}</span>
                    {isPosted ? (
                      <button type="button" className="posted-toggle is-on" onClick={() => togglePosted(platform)}>
                        {t('Posted ✓')}
                      </button>
                    ) : wanted ? (
                      <>
                        <button type="button" className="link" onClick={() => update({ platforms: targets.filter((p) => p !== platform) })}>
                          {t('Skip')}
                        </button>
                        <button type="button" onClick={() => togglePosted(platform)}>
                          {t('Mark posted')}
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => update({ platforms: [...targets, platform] })}>
                        {t('Post here too')}
                      </button>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      <ClaudeSide idea={idea} step={step} stepLabel={t(STEP_LABEL[step])} update={update} ask={ask} />

      <footer className="focus-nav">
        {index > 0 ? (
          <button type="button" onClick={() => go(steps[index - 1])}>
            ← {t(STEP_LABEL[steps[index - 1]])}
          </button>
        ) : (
          <span />
        )}
        {index < steps.length - 1 ? (
          <button type="button" className="primary" onClick={next}>
            {t(STEP_LABEL[steps[index + 1]])} →
          </button>
        ) : (
          <button type="button" className="primary" onClick={onFinish}>
            {t('Done')}
          </button>
        )}
      </footer>
    </>
  );
}

interface StartProps {
  ideas: Idea[];
  pillars: Pillar[];
  formats: Format[];
  posts: Post[];
  connected: Platform[];
  pick: (id: string) => void;
  create: (idea: Idea) => void;
  startExisting: (idea: Idea, platform: Platform, kind: ContentKind) => void;
}

function Start({ ideas, pillars, formats, posts, connected, pick, create, startExisting }: StartProps) {
  const [platform, setPlatform] = useState<Platform | ''>('');
  const [kind, setKind] = useState<ContentKind | ''>('');
  const [topic, setTopic] = useState('');
  const [formatId, setFormatId] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [screen, setScreen] = useState<Screen>('platform');
  const [back, setBack] = useState(false);

  const inProgress = ideas
    .filter((idea) => idea.status !== 'posted' && (idea.focusStep || STAGE_RANK[idea.status] >= STAGE_RANK.scripted))
    .sort((a, b) => STAGE_RANK[b.status] - STAGE_RANK[a.status])
    .slice(0, 5);

  // How far each pillar is behind its weekly target. Cross-posts would count twice, so use the busiest account.
  const behind = (id?: string) => {
    const pillar = pillars.find((item) => item.id === id);
    if (!pillar) return 0;
    const perAccount = new Map<string, number>();
    for (const post of posts) {
      if (post.pillarId === id && daysAgo(post.publishedAt) <= 7) {
        perAccount.set(post.accountId, (perAccount.get(post.accountId) ?? 0) + 1);
      }
    }
    return pillar.targetPerWeek - Math.max(0, ...perAccount.values());
  };

  const suggestions =
    platform && kind
      ? ideas
          .filter((idea) => idea.status === 'idea' && !idea.focusStep)
          .filter((idea) => (!idea.kind || idea.kind === kind) && targetsOf(idea, pillars).includes(platform))
          .sort((a, b) => behind(b.pillarId) - behind(a.pillarId) || a.createdAt.localeCompare(b.createdAt))
          .slice(0, 5)
      : [];

  const addNew = (event: React.FormEvent) => {
    event.preventDefault();
    if (!topic.trim() || !platform || !kind) return;
    const format = formats.find((item) => item.id === formatId);
    create({
      id: uid(),
      title: topic.trim(),
      hook: undefined,
      notes: format ? `Format: ${format.name}` : undefined,
      pillarId: pillarId || format?.pillarIds?.[0],
      status: 'idea',
      origin: 'own',
      formatId: format?.id,
      kind,
      mainPlatform: platform,
      platforms: [platform],
      focusStep: 'hook',
      createdAt: new Date().toISOString(),
    });
  };

  // One question per screen. Platforms with a single kind of piece skip the second question.
  const kinds: ContentKind[] = platform ? (KINDS[platform] ?? ['text']) : [];
  const screens: Screen[] = platform && kinds.length === 1 ? ['platform', 'idea'] : ['platform', 'kind', 'idea'];
  const go = (to: Screen) => {
    setBack(screens.indexOf(to) < screens.indexOf(screen));
    setScreen(to);
    window.scrollTo(0, 0);
  };
  const choosePlatform = (id: Platform) => {
    const options = KINDS[id] ?? ['text'];
    setPlatform(id);
    setKind(options.length === 1 ? options[0] : options.includes(kind as ContentKind) ? kind : '');
  };
  const position = screens.indexOf(screen);

  return (
    <div key={screen} className={back ? 'focus-screen is-back' : 'focus-screen'}>
      <p className="focus-count" aria-label={t('Question {number} of {total}', { number: position + 1, total: screens.length })}>
        {screens.map((id, index) => (
          <span key={id} className={index <= position ? 'is-on' : undefined} />
        ))}
      </p>

      {screen === 'platform' && (
        <section className="focus-step">
          <h1>{t('Where does it go first?')}</h1>
          <p className="muted">{t('Pick one. You decide about the other platforms at the very end.')}</p>
          <div className={`choice-grid${connected.length % 4 === 1 && connected.length > 4 ? ' is-three' : ''}`} role="group" aria-label={t('Platform')}>
            {connected.map((id) => {
              const info = platformInfo(id);
              return (
                <button
                  key={id}
                  type="button"
                  className="choice-card"
                  style={{ '--chip': info.color } as React.CSSProperties}
                  aria-pressed={platform === id}
                  aria-label={info.label}
                  onClick={() => choosePlatform(id)}
                  onDoubleClick={() => go((KINDS[id] ?? ['text']).length === 1 ? 'idea' : 'kind')}
                >
                  <PlatformIcon platform={id} />
                  {/* The X mark already is its name. */}
                  <span className="choice-name">{id === 'x' ? 'Twitter' : info.label}</span>
                </button>
              );
            })}
          </div>
          <footer className="focus-nav">
            <span />
            <button type="button" className="primary" disabled={!platform} onClick={() => go(screens[1])}>
              {t('Next')} →
            </button>
          </footer>

          {inProgress.length > 0 && (
            <>
              <p className="label">{t('Or pick up where you left off')}</p>
              <ul className="focus-list">
                {inProgress.map((idea) => (
                  <li key={idea.id}>
                    <button type="button" onClick={() => pick(idea.id)}>
                      <span className="grow">
                        <span className="focus-list-title">{idea.title}</span>
                        <span className="muted small">
                          {idea.kind ? t(KIND_LABEL[idea.kind]) : t('Piece')} · {t(idea.status)}
                        </span>
                      </span>
                      <PillarChip pillar={pillars.find((pillar) => pillar.id === idea.pillarId)} />
                      <span aria-hidden="true">→</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {screen === 'kind' && platform && (
        <section className="focus-step">
          <h1>{t('What kind of piece?')}</h1>
          <p className="muted">{t('For {platform}.', { platform: platformInfo(platform).label })}</p>
          <div className="choice-grid is-wide" role="group" aria-label={t('Kind of piece')}>
            {kinds.map((id) => (
              <button key={id} type="button" className="choice-card" aria-pressed={kind === id} onClick={() => setKind(id)} onDoubleClick={() => go('idea')}>
                <span className="choice-title">{t(KIND_LABEL[id])}</span>
                <span className="choice-sub">{t(KIND_HINT[id])}</span>
              </button>
            ))}
          </div>
          <footer className="focus-nav">
            <button type="button" onClick={() => go('platform')}>
              ← {t('Platform')}
            </button>
            <button type="button" className="primary" disabled={!kind} onClick={() => go('idea')}>
              {t('Next')} →
            </button>
          </footer>
        </section>
      )}

      {screen === 'idea' && platform && kind && (
        <section className="focus-step">
          <h1>{t('Which idea?')}</h1>
          <p className="muted">
            {t('{kind} for {platform}.', { kind: t(KIND_LABEL[kind]), platform: platformInfo(platform).label })}
          </p>

          {suggestions.length > 0 && (
            <>
              <p className="label">{t('From your board')}</p>
              <ul className="focus-list">
                {suggestions.map((idea) => (
                  <li key={idea.id}>
                    <button type="button" onClick={() => startExisting(idea, platform, kind)}>
                      <span className="grow">
                        <span className="focus-list-title">{idea.title}</span>
                        {idea.hook && <span className="muted small">{idea.hook}</span>}
                      </span>
                      <PillarChip pillar={pillars.find((pillar) => pillar.id === idea.pillarId)} />
                      <span aria-hidden="true">→</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="label">{suggestions.length > 0 ? t('Or a new one') : t('Nothing on your board fits yet. Write a new one')}</p>
          <form className="focus-new" onSubmit={addNew}>
            <input aria-label={t('New idea')} placeholder={t('What is it about?')} value={topic} onChange={(event) => setTopic(event.target.value)} />
            <button type="submit" disabled={!topic.trim()}>
              {t('Start')}
            </button>
          </form>
          {pillars.length > 0 && (
            <div className="watch-row" role="group" aria-label={t('Pillar')}>
              <span className="muted small">{t('Pillar')}</span>
              {pillars.map((pillar) => (
                <button
                  key={pillar.id}
                  type="button"
                  className="pill pill-small"
                  style={{ '--chip': pillar.color } as React.CSSProperties}
                  aria-pressed={pillarId === pillar.id}
                  onClick={() => setPillarId(pillarId === pillar.id ? '' : pillar.id)}
                >
                  <span className="pill-dot" aria-hidden="true" />
                  {pillar.name}
                </button>
              ))}
            </div>
          )}
          {formats.length > 0 && (
            <div className="watch-row" role="group" aria-label={t('Format')}>
              <span className="muted small">{t('Format')}</span>
              {formats
                .filter((format) => !pillarId || !format.pillarIds || format.pillarIds.includes(pillarId))
                .slice(0, 6)
                .map((format) => (
                  <button
                    key={format.id}
                    type="button"
                    className="pill pill-small"
                    title={format.hook}
                    aria-pressed={formatId === format.id}
                    onClick={() => setFormatId(formatId === format.id ? '' : format.id)}
                  >
                    {format.name}
                  </button>
                ))}
            </div>
          )}
          <footer className="focus-nav">
            <button type="button" onClick={() => go(screens[screens.length - 2])}>
              ← {t('Back')}
            </button>
            <span />
          </footer>
        </section>
      )}
    </div>
  );
}

export function Focus() {
  const ideas = useCollection<Idea>('ideas');
  const pillars = useCollection<Pillar>('pillars');
  const accounts = useCollection<Account>('accounts');
  const posts = useCollection<Post>('posts');
  const formats = useCollection<Format>('formats');
  const [ideaId, setIdeaId] = useState(() => localStorage.getItem(FOCUS_KEY) ?? '');

  const pick = (id: string) => {
    if (id) localStorage.setItem(FOCUS_KEY, id);
    else localStorage.removeItem(FOCUS_KEY);
    setIdeaId(id);
    window.scrollTo(0, 0);
  };

  const loading = ideas.loading || pillars.loading || accounts.loading || posts.loading || formats.loading;
  const error = ideas.error ?? pillars.error ?? accounts.error ?? posts.error ?? formats.error;
  const idea = ideas.items.find((item) => item.id === ideaId);
  const linked = [...new Set(accounts.items.map((account) => account.platform))];
  // Before any account is connected, every platform is on offer: making something needs no numbers.
  const connected: Platform[] = linked.length > 0 ? linked : PLATFORMS.map((platform) => platform.id);
  const update = (patch: Partial<Idea>) =>
    void ideas.change((items) => items.map((item) => (item.id === ideaId ? { ...item, ...patch } : item)));

  return (
    <div className="focus">
      <header className="focus-bar">
        <div className="brand">
          <span className="brand-dot" aria-hidden="true" />
          Focus
          {idea && <span className="focus-bar-title">{idea.title}</span>}
        </div>
        <div className="focus-bar-actions">
          {idea && (
            <button type="button" className="link" onClick={() => pick('')}>
              {t('Switch piece')}
            </button>
          )}
          <QueueButton />
          <a href="#overview">{t('Exit')}</a>
        </div>
      </header>

      <main className="focus-main">
        {error && <p className="error">{error}</p>}
        {loading ? null : ideas.mode !== 'local' ? (
          <Empty title={t('Focus works on your own data')} action={<AskClaude prompt="Set up my creator dashboard">{t('Set up with Claude')}</AskClaude>}>
            {t('It saves your script, voiceover and footage in your own data folder, and the example data is read-only.')}
          </Empty>
        ) : idea ? (
          <Piece
            key={idea.id}
            idea={idea}
            pillars={pillars.items}
            formats={formats.items}
            connected={connected}
            posted={postedOf(idea, posts.items, accounts.items)}
            update={update}
            onFinish={() => pick('')}
          />
        ) : (
          <Start
            ideas={ideas.items}
            pillars={pillars.items}
            formats={formats.items}
            posts={posts.items}
            connected={connected}
            pick={pick}
            create={(created) => {
              void ideas.save([...ideas.items, created]);
              pick(created.id);
            }}
            startExisting={(existing, platform, kind) => {
              void ideas.save(
                ideas.items.map((item) =>
                  item.id === existing.id
                    ? { ...item, kind: item.kind ?? kind, mainPlatform: platform, focusStep: stepFromStatus(item) }
                    : item,
                ),
              );
              pick(existing.id);
            }}
          />
        )}
      </main>
    </div>
  );
}
