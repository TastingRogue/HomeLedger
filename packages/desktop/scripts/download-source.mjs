import { setTimeout } from 'node:timers/promises';

// Upstream mirrors occasionally return 429/5xx. Never retry permanent HTTP
// errors or relax the caller's checksum verification.
export async function downloadSource(url, { fetchImpl = fetch, wait = setTimeout } = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let failure;
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(180000) });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      await response.body?.cancel();
      failure = new Error(`Source download failed: ${url} (${response.status})`);
      if (response.status !== 429 && response.status < 500) throw Object.assign(failure, { permanent: true });
    } catch (error) {
      if (error.permanent) throw error;
      failure = error;
    }
    if (attempt === 4) throw failure;
    await wait(1000 * 2 ** attempt);
  }
}
