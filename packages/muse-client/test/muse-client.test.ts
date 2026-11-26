import { describe, expect, it, vi } from 'vitest';

import { MuseApiError, MuseClient } from '../src/index.js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function clientWith(fetchMock: typeof fetch) {
  return new MuseClient({ apiKey: 'test-key', fetch: fetchMock, retryBaseDelayMs: 1, maxAttempts: 3 });
}

describe('MuseClient.chat', () => {
  it('envía el modelo y el esfuerzo de razonamiento y devuelve el texto', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      json(200, {
        model: 'muse-spark-1.3',
        choices: [{ finish_reason: 'stop', message: { content: '  hola  ' } }],
        usage: { prompt_tokens: 10, completion_tokens: 3 },
      }),
    );

    const result = await clientWith(fetchMock).chat({
      messages: [{ role: 'user', content: 'hola' }],
      reasoningEffort: 'medium',
    });

    expect(result).toEqual({
      text: 'hola',
      model: 'muse-spark-1.3',
      usage: { promptTokens: 10, completionTokens: 3 },
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.meta.ai/v1/chat/completions');
    expect(JSON.parse(init!.body as string)).toMatchObject({
      model: 'muse-spark-1.3',
      reasoning_effort: 'medium',
    });
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer test-key');
  });

  it('reintenta 429 y 5xx y termina devolviendo la respuesta', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(429, { error: { message: 'slow down' } }))
      .mockResolvedValueOnce(json(503, { error: { message: 'busy' } }))
      .mockResolvedValueOnce(json(200, { choices: [{ message: { content: 'ok' } }] }));

    const result = await clientWith(fetchMock).chat({ messages: [{ role: 'user', content: 'x' }] });

    expect(result.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('no reintenta un 400 y expone code/status de la API', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json(400, { error: { code: 'content_policy_violation', message: 'no' } }));

    const error = await clientWith(fetchMock)
      .chat({ messages: [{ role: 'user', content: 'x' }] })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(MuseApiError);
    expect(error).toMatchObject({ status: 400, code: 'content_policy_violation', isContentPolicy: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falla si la respuesta se cortó por longitud', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        json(200, { choices: [{ finish_reason: 'length', message: { content: 'a medias' } }] }),
      );

    await expect(
      clientWith(fetchMock).chat({ messages: [{ role: 'user', content: 'x' }] }),
    ).rejects.toMatchObject({
      code: 'truncated',
    });
  });
});

describe('MuseClient.generateImage', () => {
  it('decodifica la imagen en base64 y mapea la relación de aspecto a size', async () => {
    const png = Buffer.from('fake-image');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        json(200, { data: [{ b64_json: png.toString('base64'), revised_prompt: 'mejorado' }] }),
      );

    const image = await clientWith(fetchMock).generateImage({
      prompt: 'un faro',
      aspectRatio: '16:9',
      reasoning: 'low',
      endUserId: 'user-1',
    });

    expect(Buffer.from(image.bytes).toString()).toBe('fake-image');
    expect(image).toMatchObject({ mimeType: 'image/jpeg', revisedPrompt: 'mejorado' });
    const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ size: '1792x1024', reasoning_strength: 'low', user: 'user-1' });
  });
});
