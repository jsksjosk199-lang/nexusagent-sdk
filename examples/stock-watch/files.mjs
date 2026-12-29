import { constants, realpathSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { WatchError } from './core.mjs';

export async function readSnapshot(path, maxBytes, seen) {
  // A replaced or growing file cannot cause an unbounded read.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat({ bigint: true });
    if (!info.isFile()) throw new WatchError('Use regular CSV files.');
    // A history window must never reuse a file via another name or a hard link.
    if (seen) {
      const id = info.dev + '/' + info.ino;
      if (seen.has(id)) throw new WatchError('Choose separate snapshots.');
      seen.add(id);
    }
    if (info.size > BigInt(maxBytes)) throw new WatchError('Each CSV must be at most ' + maxBytes + ' UTF-8 bytes.');
    const bytes = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw new WatchError('Each CSV must be at most ' + maxBytes + ' UTF-8 bytes.');
    const end = await file.stat({ bigint: true });
    if (BigInt(length) !== info.size || end.size !== info.size ||
        end.mtimeNs !== info.mtimeNs || end.ctimeNs !== info.ctimeNs) {
      throw new WatchError('Snapshot changed during read.');
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
  } finally {
    await file.close();
  }
}

export function isEntry(url) {
  if (!process.argv[1]) return false;
  const entry = process.argv[1];
  if (url === pathToFileURL(entry).href) return true;
  try { return url === pathToFileURL(realpathSync(entry)).href; }
  catch { return false; }
}
