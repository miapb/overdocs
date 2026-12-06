import { describe, expect, it } from 'vitest';
import { askPrompt, splitCitations } from './ask.ts';

describe('askPrompt', () => {
  it('numbers the pages and cuts long ones', () => {
    const prompt = askPrompt(' How? ', [
      { route: '/a', title: 'Setup', repo: 'API', text: 'x'.repeat(7000) },
      { route: '/b', title: 'Use', repo: 'Web', text: 'Short.' },
    ]);
    expect(prompt).toContain(`[1] Setup (API)\n${'x'.repeat(6000)} [page cut]`);
    expect(prompt).toContain('[2] Use (Web)\nShort.');
    expect(prompt).toContain('Question: How?\n\nAnswer from the pages above');
  });
});

describe('splitCitations', () => {
  it('splits out page numbers and keeps numbers that name no page', () => {
    expect(splitCitations('It runs nightly [1][2]. See [9].', 2)).toEqual(['It runs nightly ', 1, 2, '. See [9].']);
  });
});
