import { useEffect } from 'react';
import { AskSettingsFields } from './ask-settings.tsx';
import { Toolbar } from './Toolbar.tsx';
import { useSite } from './site.ts';

/** The reader's own settings, kept in this browser. Unlike Edit hub, it is part of the built site. */
export function Preferences() {
  const { site, setAskOpen } = useSite();

  useEffect(() => {
    document.title = `Settings · ${site.title}`;
  }, [site.title]);

  return (
    <>
      <Toolbar>
        <span aria-current="page">Settings</span>
      </Toolbar>
      <article className="content about preferences">
        <h1>Settings</h1>
        <p className="lead">Kept in this browser only. Nothing here is sent to the hub.</p>
        {site.ask ? (
          <section aria-labelledby="ask-settings-title">
            <h2 id="ask-settings-title">Ask the docs</h2>
            <p className="muted">
              The model that answers questions in{' '}
              <button type="button" className="link-button" onClick={() => setAskOpen(true)}>
                Ask
              </button>
              . Your question and the pages it finds go straight from this browser to the service you choose, with your own key.
            </p>
            <AskSettingsFields />
          </section>
        ) : (
          <p className="muted">This hub has nothing to set.</p>
        )}
      </article>
    </>
  );
}
