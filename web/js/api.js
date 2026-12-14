/**
 * API & Binary Utility Module
 * Connects the frontend directly to the Java HuffmanService HTTP endpoints.
 */

export async function checkHealth() {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Java backend unreachable');
  }
  return res.json();
}

export async function listSamples() {
  const res = await fetch('/api/samples', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load samples list');
  }
  return data.samples || [];
}

export async function loadSample(name) {
  const res = await fetch(`/api/samples/load?name=${encodeURIComponent(name)}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to load sample "${name}"`);
  }
  return data;
}

export async function compressPayload(bodyBytesOrText, filename) {
  const res = await fetch('/api/compress', {
    method: 'POST',
    headers: {
      'Content-Type': typeof bodyBytesOrText === 'string'
        ? 'text/plain; charset=utf-8'
        : 'application/octet-stream',
      'X-Filename': encodeURIComponent(filename || 'input.txt'),
    },
    body: bodyBytesOrText,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Compression failed (HTTP ${res.status})`);
  }
  return data;
}

export async function decompressPayload(huffBytes, filename) {
  const res = await fetch('/api/decompress', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Filename': encodeURIComponent(filename || 'archive.huff'),
    },
    body: huffBytes,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Decompression failed (HTTP ${res.status})`);
  }
  return data;
}

export async function analyzeText(text) {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: text,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Analysis failed (HTTP ${res.status})`);
  }
  return data;
}

export function base64ToUint8Array(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function triggerBinaryDownload(bytes, filename, mimeType = 'application/octet-stream') {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerTextDownload(text, filename) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '0 B';
  if (bytes < 1024) return `${bytes.toLocaleString()} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 ? 1 : 2)} ${units[idx]} (${bytes.toLocaleString()} B)`;
}

export function formatBytesShort(bytes) {
  if (bytes < 1024) return `${bytes.toLocaleString()} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 ? 1 : 2)} ${units[idx]}`;
}
