import { useId, useSyncExternalStore } from 'react';
import type { AskProvider } from '../core/config.ts';
import { type AskSettings, DEFAULT_BASE_URL } from './ask-client.ts';
import { useSite } from './site.ts';

const SETTINGS_KEY = 'overdocs-ask';
const KEY_KEY = 'overdocs-ask-key';

export interface Service {
  id: string;
  label: string;
  provider: AskProvider;
  baseUrl?: string;
  model?: string;
  modelHint: string;
  needsKey: boolean;
  keyUrl?: string;
  note?: string;
}

const SERVICES: Service[] = [
  {
    id: 'ollama',
    label: 'Ollama on this PC (free)',
    provider: 'openai',
    baseUrl: '',
    modelHint: 'qwen3.5:9b',
    needsKey: false,
    note: 'Needs Ollama running on this PC; nothing leaves it. A hub on another address must be allowed in OLLAMA_ORIGINS.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (free models)',
    provider: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
    modelHint: 'openrouter/free, or a model ending in :free',
    needsKey: true,
    keyUrl: 'https://openrouter.ai/settings/keys',
    note: 'openrouter/free picks a free model for each question. Free use has a daily limit.',
  },
  {
    id: 'gemini',
    label: 'Gemini (free tier)',
    provider: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-flash-latest',
    modelHint: 'gemini-flash-latest',
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    note: 'The free tier has a daily limit, and Google may use free-tier questions to improve its models.',
  },
  {
    id: 'claude',
    label: 'Claude (Anthropic)',
    provider: 'anthropic',
    baseUrl: '',
    model: 'claude-sonnet-5-5',
    modelHint: 'claude-sonnet-5-5',
    needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  { id: 'other', label: 'Other (OpenAI-compatible)', provider: 'openai', modelHint: 'gpt-5', needsKey: false },
];

export type Stored = AskSettings & { remember: boolean; service?: string };

// Settings saved before services existed, or a hub's config, name no service: it is told from the address.
export function serviceOf({ service, provider, baseUrl }: Stored): Service {
  const chosen = SERVICES.find((s) => s.id === service);
  if (chosen) return chosen;
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (provider === 'anthropic') return SERVICES.find((s) => s.id === 'claude')!;
  if (!base || base === DEFAULT_BASE_URL.openai) return SERVICES[0]!;
  return SERVICES.find((s) => s.baseUrl === base) ?? SERVICES.at(-1)!;
}

export function isReady(settings: Stored): boolean {
  return Boolean(settings.model.trim() && (!serviceOf(settings).needsKey || settings.key.trim()));
}

function readSettings(defaults: Partial<AskSettings>): Stored {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Stored>;
  const remembered = localStorage.getItem(KEY_KEY);
  return {
    service: saved.service,
    provider: saved.provider ?? defaults.provider ?? 'openai',
    baseUrl: saved.baseUrl ?? defaults.baseUrl ?? '',
    model: saved.model ?? defaults.model ?? '',
    key: remembered ?? sessionStorage.getItem(KEY_KEY) ?? '',
    remember: remembered !== null,
  };
}

// The key stays in this browser: for this tab only, unless the reader asks to keep it.
function saveSettings({ key, remember, ...rest }: Stored): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest));
  localStorage.removeItem(KEY_KEY);
  sessionStorage.removeItem(KEY_KEY);
  if (key) (remember ? localStorage : sessionStorage).setItem(KEY_KEY, key);
}

// One copy for the chat and the Settings page, so a change in one shows in the other.
let current: Stored | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAskSettings(): [Stored, (change: Partial<Stored>) => void] {
  const { site } = useSite();
  const settings = useSyncExternalStore(subscribe, () => (current ??= readSettings(site.ask ?? {})));
  const update = (change: Partial<Stored>) => {
    current = { ...(current ?? settings), ...change };
    saveSettings(current);
    for (const l of listeners) l();
  };
  return [settings, update];
}

/** Service, model and key. `id` lets a button elsewhere focus the first field. */
export function AskSettingsFields({ id }: { id?: string }) {
  const [settings, update] = useAskSettings();
  const service = serviceOf(settings);
  const keyHelp = useId();
  return (
    <div className="ask-fields">
      <label>
        <span>Service</span>
        <select
          id={id}
          value={service.id}
          onChange={(e) => {
            const next = SERVICES.find((s) => s.id === e.target.value)!;
            // A key for one service is no use to another, and must not be sent to it.
            update({ service: next.id, provider: next.provider, baseUrl: next.baseUrl ?? '', model: next.model ?? '', key: '' });
          }}
        >
          {SERVICES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {service.note && <p className="muted small">{service.note}</p>}
      {(service.id === 'other' || service.id === 'ollama') && (
        <label>
          <span>API address</span>
          <input value={settings.baseUrl} placeholder={DEFAULT_BASE_URL[settings.provider]} onChange={(e) => update({ baseUrl: e.target.value })} />
        </label>
      )}
      <label>
        <span>Model</span>
        <input value={settings.model} placeholder={service.modelHint} onChange={(e) => update({ model: e.target.value })} />
      </label>
      {service.id !== 'ollama' && (
        <>
          <label>
            <span>API key</span>
            <input
              type="password"
              autoComplete="off"
              value={settings.key}
              placeholder={service.id === 'other' ? 'If the service needs one' : ''}
              aria-describedby={service.keyUrl ? keyHelp : undefined}
              onChange={(e) => update({ key: e.target.value })}
            />
          </label>
          {service.keyUrl && (
            <p id={keyHelp} className="muted small">
              <a href={service.keyUrl} target="_blank" rel="noreferrer">
                Get a key
              </a>{' '}
              from {service.label.replace(/ \(.*\)$/, '')}.
            </p>
          )}
          <label className="ask-remember">
            <input type="checkbox" checked={settings.remember} onChange={(e) => update({ remember: e.target.checked })} />
            <span>Keep the key in this browser after the tab closes</span>
          </label>
        </>
      )}
    </div>
  );
}
