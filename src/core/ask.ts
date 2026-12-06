export interface AskPage {
  route: string;
  title: string;
  repo: string;
  text: string;
}

export const ASK_PAGES = 5;
const PAGE_CHARS = 6000;

export const ASK_SYSTEM = [
  'You answer questions about a set of software projects, using only the documentation pages you are given.',
  'Each page has a number. After each claim, cite the pages it comes from as [1] or [2][3]. If the pages do not answer',
  'the question, say so in one sentence and do not guess. Write plain, short paragraphs for readers who may not read',
  'code, in the language of the question. No headings.',
].join(' ');

/** The question with the numbered pages it may be answered from. */
export function askPrompt(question: string, pages: AskPage[]): string {
  const blocks = pages.map((p, i) => {
    const text = p.text.length > PAGE_CHARS ? `${p.text.slice(0, PAGE_CHARS)} [page cut]` : p.text;
    return `[${i + 1}] ${p.title} (${p.repo})\n${text}`;
  });
  // Repeated after the pages: small models forget the system prompt's citation rule by then.
  return `Pages:\n\n${blocks.join('\n\n')}\n\nQuestion: ${question.trim()}\n\nAnswer from the pages above, with [n] after each claim.`;
}

/** An answer split into text and citations; a number that names no page stays text. */
export function splitCitations(answer: string, pages: number): (string | number)[] {
  const out: (string | number)[] = [];
  let last = 0;
  for (const m of answer.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    if (n < 1 || n > pages) continue;
    if (m.index > last) out.push(answer.slice(last, m.index));
    out.push(n);
    last = m.index + m[0].length;
  }
  if (last < answer.length) out.push(answer.slice(last));
  return out;
}
