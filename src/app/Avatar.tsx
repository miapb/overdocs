import { useState } from 'react';
import { assetUrl } from '../core/links.ts';
import { initials, repoColor, useSite, withBase } from './site.ts';

export function RepoAvatar({ slug }: { slug: string }) {
  const { site } = useSite();
  const source = site.sources.find((s) => s.slug === slug);
  const [broken, setBroken] = useState(false);
  const icon = source?.icon;
  if (icon && !broken) {
    return (
      <span className="avatar avatar-icon" aria-hidden="true">
        <img src={/^https:/.test(icon) ? icon : withBase(assetUrl(slug, icon))} alt="" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className="avatar" style={{ background: repoColor(site, slug) }} aria-hidden="true">
      {initials(source?.label ?? slug)}
    </span>
  );
}
