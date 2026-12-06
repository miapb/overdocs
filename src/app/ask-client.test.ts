import { describe, expect, it } from 'vitest';
import { errorText } from './ask-client.ts';

describe('errorText', () => {
  it("puts a hint before the provider's own message", () => {
    const body = JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model: claude-sonne-5-5' } });
    expect(errorText(404, body)).toBe('The service does not know this model. Check its name. model: claude-sonne-5-5');
  });

  it('reads a plain string error and keeps text that is not JSON', () => {
    expect(errorText(401, '{"error":"bad key"}')).toBe('The API key was not accepted. bad key');
    expect(errorText(500, 'Internal error')).toBe('The service answered 500. Internal error');
  });
});
