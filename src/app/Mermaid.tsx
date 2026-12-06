import { useEffect, useId, useRef, useState } from 'react';
import { useSite } from './site.ts';

let ready: Promise<typeof import('mermaid').default> | undefined;

function loadMermaid(dark: boolean) {
  ready ??= import('mermaid').then(({ default: mermaid }) => mermaid);
  return ready.then((mermaid) => {
    const style = getComputedStyle(document.documentElement);
    const token = (name: string) => style.getPropertyValue(name).trim();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      fontFamily: token('--font-sans'),
      themeVariables: {
        darkMode: dark,
        background: token('--soft'),
        primaryColor: token('--panel'),
        primaryTextColor: token('--text'),
        primaryBorderColor: token('--guide'),
        secondaryColor: token('--accent-soft'),
        tertiaryColor: token('--soft-strong'),
        lineColor: token('--muted'),
        textColor: token('--text'),
        edgeLabelBackground: token('--soft'),
      },
    });
    return mermaid;
  });
}

export function Mermaid({ code }: { code: string }) {
  const { dark } = useSite();
  const ref = useRef<HTMLDivElement>(null);
  const id = 'mermaid-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setError(undefined);
    loadMermaid(dark)
      .then((mermaid) => mermaid.render(id, code))
      .then(({ svg }) => {
        if (!cancelled && ref.current) ref.current.innerHTML = svg;
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [code, id, dark]);

  if (error) {
    return (
      <div className="mermaid-error">
        <p>This diagram could not be drawn: {error}</p>
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    );
  }
  return <div className="mermaid" ref={ref} role="img" aria-label="Diagram" />;
}
