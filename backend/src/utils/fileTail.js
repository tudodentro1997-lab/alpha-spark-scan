import fs from 'fs';

export function readLastLines(filePath, { maxLines = 50, maxBytes = 256 * 1024 } = {}) {
  if (!fs.existsSync(filePath)) return [];

  const lineLimit = Math.max(1, Number(maxLines) || 50);
  const byteLimit = Math.max(1024, Number(maxBytes) || (256 * 1024));
  const stat = fs.statSync(filePath);
  if (stat.size === 0) return [];

  const bytesToRead = Math.min(stat.size, byteLimit);
  const start = Math.max(0, stat.size - bytesToRead);
  const buffer = Buffer.allocUnsafe(bytesToRead);
  const fd = fs.openSync(filePath, 'r');

  try {
    fs.readSync(fd, buffer, 0, bytesToRead, start);
  } finally {
    fs.closeSync(fd);
  }

  const lines = buffer.toString('utf8').split(/\r?\n/);
  if (start > 0) lines.shift();
  return lines.filter(Boolean).slice(-lineLimit);
}
