import { createInterface } from 'node:readline';
const lines = createInterface({ input: process.stdin });
lines.on('line', line => {
  const request = JSON.parse(line);
  if (request.requestId === 'exit') return process.exit(1);
  const send = () => process.stdout.write(`${JSON.stringify({ ok: true, result: { requestId: request.requestId } })}\n`);
  if (request.requestId === 'slow') setTimeout(send, 5000); else send();
});
