// Models write names in backticks even when asked for plain prose.
export const withCode = (text: string) => text.split('`').map((part, j) => (j % 2 ? <code key={j}>{part}</code> : part));
