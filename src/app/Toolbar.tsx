import type { ReactNode } from 'react';
import { ASK_PANEL_ID } from './Ask.tsx';
import { type ReadingMode, type Theme, languageName, useSite } from './site.ts';

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="segmented">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={typeof o.label === 'string' ? undefined : o.title}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const SUN = (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

const MOON = (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

function LanguageSwitch() {
  const { site, lang, setLang } = useSite();
  if (site.languages.length < 2) return null;
  return (
    <label className="lang-switch">
      <span className="visually-hidden">Language</span>
      <select value={lang} onChange={(e) => setLang(e.target.value)}>
        {site.languages.map((l) => (
          <option key={l} value={l}>
            {languageName(l, l)}
          </option>
        ))}
      </select>
    </label>
  );
}

function AskToggle() {
  const { site, askOpen, setAskOpen } = useSite();
  if (!site.ask) return null;
  return (
    <button type="button" className="ask-toggle" aria-pressed={askOpen} aria-controls={ASK_PANEL_ID} onClick={() => setAskOpen(!askOpen)}>
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M2.75 3.75a1 1 0 0 1 1-1h8.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5v-2.5h-.25a1 1 0 0 1-1-1z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      Ask
    </button>
  );
}

export function Toolbar({ children }: { children?: ReactNode }) {
  const { mode, setMode, theme, setTheme } = useSite();
  return (
    <header className="toolbar">
      <div className="crumbs">{children}</div>
      <Segmented<ReadingMode>
        label="Reading mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'developer', label: 'Developer', title: 'The page as written, with code and file details' },
          { value: 'overview', label: 'Overview', title: 'For readers who skip the code: code folded, file details hidden, words explained' },
        ]}
      />
      <Segmented<Theme>
        label="Theme"
        value={theme}
        onChange={setTheme}
        options={[
          { value: 'light', label: SUN, title: 'Light' },
          { value: 'dark', label: MOON, title: 'Dark' },
          { value: 'auto', label: 'Auto', title: 'Follow the system' },
        ]}
      />
      <LanguageSwitch />
      <AskToggle />
    </header>
  );
}
