import picomatch from 'picomatch';

/** Matches repo paths the way the folder walker does: case-insensitive, dot folders skipped. */
export function fileMatcher(include: string[], exclude: string[]): (path: string) => boolean {
  const options = { dot: false, nocase: true };
  const included = picomatch(include, options);
  const excluded = picomatch(exclude, options);
  return (path) => included(path) && !excluded(path);
}
