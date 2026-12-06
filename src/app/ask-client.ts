import type { AskProvider } from '../core/config.ts';

export interface AskSettings {
  provider: AskProvider;
  baseUrl: string;
  model: string;
  key: string;
  reasoningEffort?: string;
}

export const DEFAULT_BASE_URL: Record<AskProvider, string> = {
  openai: 'http://localhost:11434/v1',
  anthropic: 'https://api.anthropic.com',
};

const STATUS_HINT: Record<number, string> = {
  401: 'The API key was not accepted.',
  403: 'The API key was not accepted.',
  404: 'The service does not know this model. Check its name.',
  429: 'Too many questions, or the free limit is used up. Try again later.',
};

/** The provider's own message when it sent one in JSON, after a hint for the common cases. */
export function errorText(status: number, body: string): string {
  let message = body.slice(0, 300);
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    message = (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ?? parsed.message ?? message;
  } catch {
    // Not JSON: keep the start of the text.
  }
  const hint = STATUS_HINT[status] ?? `The service answered ${status}.`;
  return `${hint} ${message}`.trim();
}

/** Streams the model's answer, calling onText with the text so far. Talks to the provider straight from the browser. */
export async function streamAnswer(
  settings: AskSettings,
  system: string,
  prompt: string,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '') || DEFAULT_BASE_URL[settings.provider];
  const claude = settings.provider === 'anthropic';
  const res = await fetch(claude ? `${base}/v1/messages` : `${base}/chat/completions`, {
    method: 'POST',
    signal,
    headers: claude
      ? {
          'Content-Type': 'application/json',
          'x-api-key': settings.key,
          'anthropic-version': '2023-06-01',
          // The reader's own key in the reader's own browser, which is what this header allows.
          'anthropic-dangerous-direct-browser-access': 'true',
        }
      : { 'Content-Type': 'application/json', ...(settings.key && { Authorization: `Bearer ${settings.key}` }) },
    body: JSON.stringify(
      claude
        ? { model: settings.model, max_tokens: 1500, stream: true, system, messages: [{ role: 'user', content: prompt }] }
        : {
            model: settings.model,
            stream: true,
            temperature: 0.2,
            ...(settings.reasoningEffort && { reasoning_effort: settings.reasoningEffort }),
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: prompt },
            ],
          },
    ),
  });
  if (!res.ok || !res.body) throw new Error(errorText(res.status, await res.text()));

  let answer = '';
  const read = (line: string) => {
    const data = line.startsWith('data:') ? line.slice(5).trim() : '';
    if (!data || data === '[DONE]') return;
    const event = JSON.parse(data) as {
      type?: string;
      delta?: { text?: string };
      choices?: { delta?: { content?: string } }[];
      error?: { message?: string };
    };
    if (event.error) throw new Error(event.error.message ?? 'The model sent an error.');
    const piece = claude ? (event.type === 'content_block_delta' ? event.delta?.text : undefined) : event.choices?.[0]?.delta?.content;
    if (!piece) return;
    answer += piece;
    onText(visible(answer));
  };
  let buffer = '';
  // A reader, not for await: older Safari can't iterate a stream.
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    const lines = (buffer + r.value).split('\n');
    buffer = lines.pop()!;
    lines.forEach(read);
  }
  read(buffer);
  return visible(answer);
}

// Some local reasoning models put their thinking in the answer, at times without the opening tag.
const visible = (answer: string) =>
  answer
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/^[\s\S]*<\/think>/, '')
    .trimStart();
