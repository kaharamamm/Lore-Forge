import { useEffect, useState } from 'preact/hooks';
import type { AiClient, AiState, PictureCheck, PictureProvider } from '../../shared/api.ts';
import { t, tj } from '../i18n.tsx';
import { Dialog } from './dialog.tsx';
import { Icon } from './icon.tsx';
import { Select } from './select.tsx';

type Notice = { tone: 'ok' | 'error'; text: string };

/**
 * Connect AI: puts Lore-Forge into AI apps (its MCP server, `lore mcp`), so an assistant asked for a story writes
 * the whole book here, and sets up the picture service it makes pictures with (the user's own key).
 */
export function ConnectAi({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<AiState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notices, setNotices] = useState<Record<string, Notice>>({});
  const note = (id: string, n: Notice | null) => setNotices((m) => { const next = { ...m }; if (n) next[id] = n; else delete next[id]; return next; });
  useEffect(() => void window.lore.aiState().then(setState), []);

  const toggle = async (c: AiClient) => {
    setBusy(c.id);
    note(c.id, null);
    try {
      const on = c.connected !== 'yes';
      const next = await window.lore.aiConnect(c.id, on);
      setState((s) => (s ? { ...s, clients: s.clients.map((x) => (x.id === c.id ? next : x)) } : s));
      note(c.id, { tone: 'ok', text: on ? t('Connected. {after}', { after: t(c.after) }) : t('Removed from this app.') });
    } catch (e) {
      note(c.id, { tone: 'error', text: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
    } finally {
      setBusy(null);
    }
  };
  const copy = async (id: string, text: string) => {
    await window.lore.copyText(text);
    note(id, { tone: 'ok', text: t('Copied.') });
  };

  return (
    <Dialog title={t('Connect AI')} onClose={onClose} class="connect-ai" footer={<button type="button" class="primary ai-done" onClick={onClose}>{t('Done')}</button>}>
      <p class="ai-intro">
        <Icon name="magic-lamp" class="ai-intro-mark" />
        <span>{tj('Let an AI assistant write in Lore-Forge. Connect your AI app once, then ask it something like {example}. It makes a new book on your shelf with characters, places, relationships, a timeline, the chapters and pictures, checks it for contradictions, and you can keep editing it here.', { example: <q>{t('Write me a story about camels in Lore-Forge')}</q> })}</span>
      </p>
      {!state && <p class="muted" role="status">{t('Looking for AI apps…')}</p>}
      {state && (
        <>
          <section class="settings-section" aria-labelledby="ai-apps">
            <h3 id="ai-apps" class="settings-heading">{t('AI apps')}</h3>
            {state.unavailable && <p class="ai-notice is-error" role="alert">{state.unavailable}</p>}
            {!state.clients.length && <p class="settings-help muted ai-none">{t('No AI app was found on this computer: Claude Desktop, Claude Code and Codex are connected here once installed. For another app, copy the settings below.')}</p>}
            <ul class="ai-apps">
              {state.clients.map((c) => (
                <li key={c.id} class={`ai-app${c.connected === 'yes' ? ' is-connected' : ''}`}>
                  <span class="ai-app-name">{c.name}</span>
                  <span class="ai-app-status muted">
                    {c.connected === 'yes' ? <><Icon name="check-mark" /> {t('Connected')}</> : c.connected === 'elsewhere' ? t('Connected to another copy of Lore-Forge') : t('Not connected')}
                  </span>
                  {c.canConnect || c.connected === 'yes' ? (
                    <button type="button" class={c.connected === 'yes' ? 'ghost small ai-disconnect' : 'small ai-connect'} disabled={busy !== null} aria-label={c.connected === 'yes' ? t('Remove Lore-Forge from {app}', { app: c.name }) : t('Connect Lore-Forge to {app}', { app: c.name })}
                      onClick={() => void toggle(c)}>
                      {busy === c.id ? t('Working…') : c.connected === 'yes' ? t('Remove') : c.connected === 'elsewhere' ? t('Connect this copy') : t('Connect')}
                    </button>
                  ) : c.command ? (
                    <button type="button" class="ghost small ai-copy-command" onClick={() => void copy(c.id, c.command!)} title={c.command}>{t('Copy command')}</button>
                  ) : <span />}
                  {notices[c.id] && <p class={`ai-notice${notices[c.id]!.tone === 'error' ? ' is-error' : ''}`} role={notices[c.id]!.tone === 'error' ? 'alert' : 'status'}>{notices[c.id]!.text}{c.command && !c.canConnect && notices[c.id]!.tone === 'ok' ? ` ${t('Paste it into a terminal and press Enter.')}` : ''}</p>}
                </li>
              ))}
            </ul>
            {state.setup && (
              <p class="settings-help muted ai-other">
                {tj('Another app (Windsurf, VS Code, Gemini CLI, …)? {button} and paste them into its MCP servers.', {
                  button: <button type="button" class="link-button ai-copy-setup" onClick={() => void copy('setup', state.setup!)}>{t('Copy the settings')}</button>,
                })}
                {notices['setup'] && <span class="ai-copied" role="status"> {notices['setup'].text}</span>}
              </p>
            )}
          </section>
          <Pictures initial={state.pictures} onSaved={(pictures) => setState((s) => (s ? { ...s, pictures } : s))} />
        </>
      )}
    </Dialog>
  );
}

function Pictures({ initial, onSaved }: { initial: AiState['pictures']; onSaved: (p: AiState['pictures']) => void }) {
  const [pics, setPics] = useState(initial);
  const [provider, setProvider] = useState<PictureProvider | 'none'>(initial.provider);
  const [key, setKey] = useState('');
  const [result, setResult] = useState<Notice | null>(null);
  const [working, setWorking] = useState(false);
  /** The image models the key can use (asked from the service), the one it would pick by itself, and the choice. */
  const [list, setList] = useState<{ provider: PictureProvider; models: string[]; best: string } | null>(null);
  const [chosen, setChosen] = useState('');
  const info = pics.providers.find((p) => p.id === provider);
  const savedKey = provider !== 'none' ? pics.keys[provider] : undefined;
  const models = list && list.provider === provider ? list : null;
  const dirty = provider !== pics.provider || key.trim() !== '' || (!!models && !!chosen && chosen !== (pics.models[provider as PictureProvider] ?? models.best));
  // With a saved key, the service's models are asked for at once, so one can be chosen without pasting the key again.
  useEffect(() => {
    setChosen('');
    if (provider === 'none' || info?.noKey || !savedKey) return;
    let live = true;
    void window.lore.aiCheckPictures(provider).then((c) => {
      if (!live || !c.ok) return;
      setList({ provider, models: c.models, best: c.model });
      setChosen(pics.models[provider] && c.models.includes(pics.models[provider]!) ? pics.models[provider]! : c.model);
    });
    return () => { live = false; };
  }, [provider, savedKey]);

  const save = async () => {
    setWorking(true);
    setResult(null);
    try {
      if (provider === 'none') {
        const next = await window.lore.aiSavePictures({ provider: 'none' });
        setPics(next);
        onSaved(next);
        setResult({ tone: 'ok', text: t('Saved. AI assistants will not make pictures; they still write visual descriptions.') });
        return;
      }
      const check: PictureCheck = await window.lore.aiCheckPictures(provider, key.trim() || undefined);
      if (!check.ok) {
        setResult({ tone: 'error', text: check.error });
        return;
      }
      // The model chosen in the list when the key offers it, else the one the service would pick.
      const model = chosen && check.models.includes(chosen) ? chosen : check.model;
      const next = await window.lore.aiSavePictures({ provider, ...(key.trim() ? { key: key.trim() } : {}), model });
      setPics(next);
      onSaved(next);
      setKey('');
      if (!info?.noKey) {
        setList({ provider, models: check.models, best: check.model });
        setChosen(model);
      }
      setResult({ tone: 'ok', text: info?.noKey ? t('Saved. Pictures will be drawn by Codex on your ChatGPT plan.') : t('Saved. Pictures will be made with {service} {model}.', { service: info?.label, model }) });
    } finally {
      setWorking(false);
    }
  };
  const forget = async () => {
    if (provider === 'none') return;
    const next = await window.lore.aiForgetKey(provider);
    setPics(next);
    onSaved(next);
    setProvider(next.provider);
    setResult({ tone: 'ok', text: t('The key was deleted from this computer.') });
  };

  return (
    <section class="settings-section ai-pictures" aria-labelledby="ai-pictures">
      <h3 id="ai-pictures" class="settings-heading">{t('Pictures')}</h3>
      <p class="settings-help muted">
        {t('AI assistants can make a picture for every character, place, item and event, and the book cover, with an image service you choose. It uses your own API key and account: each picture usually costs a few cents. The key stays on this computer.')}
      </p>
      <div class="settings-row">
        <span class="settings-label" id="ai-service-label">{t('Service')}</span>
        <div class="status-pills ai-services" role="radiogroup" aria-labelledby="ai-service-label" onKeyDown={(e) => {
          // Arrow keys move the choice, as in any radio group.
          const ids: (PictureProvider | 'none')[] = ['none', ...pics.providers.map((p) => p.id)];
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          const next = ids[(ids.indexOf(provider) + step + ids.length) % ids.length]!;
          setProvider(next);
          setKey('');
          setResult(null);
          requestAnimationFrame(() => (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
        }}>
          {([{ id: 'none', label: t('None') }, ...pics.providers] as { id: PictureProvider | 'none'; label: string }[]).map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={provider === p.id} tabIndex={provider === p.id ? 0 : -1} class={`pill ai-service-${p.id}`}
              onClick={() => { setProvider(p.id); setKey(''); setResult(null); }}>{p.label}</button>
          ))}
        </div>
      </div>
      {provider !== 'none' && info?.noKey && (
        <div class="settings-row">
          <span class="settings-label" aria-hidden="true" />
          <p class="muted settings-help ai-no-key">
            {t('No API key: the Codex app on this computer draws the pictures, signed in with your ChatGPT plan. A picture takes one to two minutes and counts against your plan\'s Codex usage.')}{' '}
            <a class="ai-get-codex" href={info.keyPage} target="_blank" rel="noreferrer">{t('Get Codex')}</a>
          </p>
        </div>
      )}
      {provider !== 'none' && info && !info.noKey && (
        <>
          <div class="settings-row">
            <label class="settings-label" for="ai-key">{t('API key')}</label>
            <div class="ai-key-row">
              <input id="ai-key" class="ai-key" type="password" autoComplete="off" spellcheck={false} value={key} onInput={(e) => setKey(e.currentTarget.value)}
                placeholder={savedKey ? t('Saved key {key}; paste a new one to replace it', { key: savedKey }) : t('Paste your {service} API key', { service: info.label })} aria-describedby="ai-key-help" />
              <a class="ghost small ai-get-key button-link" href={info.keyPage} target="_blank" rel="noreferrer">{t('Get a key')} <Icon name="plain-arrow" class="point-right" /></a>
            </div>
          </div>
          {models && models.models.length > 0 && (
            <div class="settings-row">
              <span class="settings-label" id="ai-model-label">{t('Model')}</span>
              <Select class="ai-model" value={chosen || models.best} aria-label={t('Model')}
                options={[...models.models].sort((a, b) => (a === models.best ? -1 : b === models.best ? 1 : a.localeCompare(b))).map((m) => ({ value: m, label: m === models.best ? t('{model} (newest)', { model: m }) : m }))}
                onChange={(v) => { setChosen(v); setResult(null); }} />
            </div>
          )}
          <div class="settings-row">
            <span class="settings-label" aria-hidden="true" />
            <p id="ai-key-help" class="muted settings-help">
              {models ? t('The models your key can use, as {service} lists them now.', { service: info.label }) : pics.models[provider] ? t('Model: {model}, the newest your key could use when it was checked. Check and save looks for a newer one.', { model: pics.models[provider] }) : t('The newest image model your key can use is found automatically. Check and save lists the others to choose from.')}
              {savedKey && <> <button type="button" class="link-button ai-forget" onClick={() => void forget()}>{t('Delete the saved key')}</button></>}
            </p>
          </div>
        </>
      )}
      <div class="ai-pictures-actions">
        {result && <p class={`ai-notice${result.tone === 'error' ? ' is-error' : ''}`} role={result.tone === 'error' ? 'alert' : 'status'}>{result.text}</p>}
        <button type="button" class="primary small ai-save-pictures" disabled={working || (!dirty && !(provider !== 'none' && (savedKey || info?.noKey)))} onClick={() => void save()}>
          {working ? t('Checking…') : provider === 'none' ? t('Save') : t('Check and save')}
        </button>
      </div>
    </section>
  );
}
