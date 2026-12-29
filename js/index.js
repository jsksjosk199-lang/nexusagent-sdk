// Server-side Node.js client for the NEXUS public API.
import {discard, responseJson, ResponseError} from './response.js';
const utf8 = new TextEncoder();

async function post(path, field, value, maxUnits, maxBytes) {
  if (typeof value !== 'string') throw new TypeError(field + ' must be a string');
  if (!value.trim() || value.length > maxUnits || /[\uD800-\uDFFF]/u.test(value)) {
    throw new RangeError('Invalid ' + field + ' length or Unicode');
  }
  if (field === 'csv' && (value.includes('\0') || utf8.encode(value).length > 8192)) {
    throw new RangeError('CSV must be valid text up to 8192 UTF-8 bytes');
  }
  const body = JSON.stringify({ [field]: value });
  if (utf8.encode(body).length > maxBytes) throw new RangeError('Encoded request too large');
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') throw new Error('NEXUS TLS verification required');
  let response;
  try {
    response = await fetch('https://www.nexusagent.link/v1/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body, credentials: 'omit', cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    });
  } catch (error) {
    throw new Error(error?.name === 'TimeoutError' ? 'NEXUS timeout' : 'NEXUS connection failed');
  }
  if (response.status !== 200) {
    discard(response.body);
    throw new Error('NEXUS HTTP ' + response.status);
  }
  let result;
  try {
    result = await responseJson(response, undefined, 1024 * 1024);
  } catch (error) {
    if (error instanceof ResponseError) throw error;
    throw new Error('NEXUS response interrupted');
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Invalid NEXUS response');
  return result;
}

export const plan = objective => post('plan', 'objective', objective, 1000, 8192);
export const clean = text => post('clean', 'text', text, 4096, 16384);
export const runCsv = csv => post('run', 'csv', csv, 8192, 16384);
