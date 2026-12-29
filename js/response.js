// Limit decoded bytes too, even with chunked transfer or compression.
export const maxResponseBytes = 256 * 1024;
export class ResponseError extends Error {}

export function requireShape(ok) {
  if (!ok) throw new ResponseError('UNEXPECTED_RESPONSE');
}

export function parseJson(text) {
  try {
    return JSON.parse(text, (_, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError();
      return value;
    });
  }
  catch { throw new ResponseError('INVALID_JSON'); }
}

export function discard(stream) {
  // Do not hold up a STOP while a peer completes its response.
  stream?.cancel().catch(() => {});
}

export async function responseJson(response, progress, limit = maxResponseBytes) {
  if (response.status !== 200 || response.redirected) {
    discard(response.body);
    throw new ResponseError(response.redirected ? 'UNEXPECTED_RESPONSE' : 'HTTP_STATUS');
  }
  return parseJson(await boundedText(response, limit, progress));
}

export async function boundedText(response, limit = maxResponseBytes, progress) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid response limit');
  if (Number(response.headers?.get('content-length')) > limit) {
    discard(response.body);
    throw new ResponseError('RESPONSE_TOO_LARGE');
  }
  requireShape(response.body?.getReader);
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0, text = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new ResponseError('RESPONSE_TOO_LARGE');
      try { text += decoder.decode(value, {stream: true}); }
      catch { throw new ResponseError('INVALID_UTF8'); }
    }
    try { text += decoder.decode(); }
    catch { throw new ResponseError('INVALID_UTF8'); }
    if (progress) progress.lastObserved = 'body-read';
    return text;
  } catch (error) {
    discard(reader);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
