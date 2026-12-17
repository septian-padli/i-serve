import { appendFileSync } from 'node:fs';
import { isIP, Socket } from 'node:net';
import nodemailer from 'nodemailer';

const reportPath = process.env.SEED_NETWORK_REPORT;
if (!reportPath) throw new Error('SEED_NETWORK_REPORT is required');
let externalRequests = 0;
let smtpRequests = 0;
let localRequests = 0;

function checkHost(host: string): void {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    normalized === 'localhost' ||
    normalized === '::1' ||
    (isIP(normalized) === 4 && normalized.startsWith('127.'))
  ) {
    localRequests += 1;
    return;
  }
  externalRequests += 1;
  throw new Error('Seed network proof blocked a non-loopback request');
}

const originalFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ) => {
    checkHost(
      new URL(input instanceof Request ? input.url : String(input)).hostname,
    );
    return originalFetch(input, init);
  }) as typeof fetch,
  originalFetch,
);

const originalConnect = Socket.prototype.connect;
Socket.prototype.connect = function (
  this: Socket,
  ...args: Parameters<typeof originalConnect>
) {
  const first: unknown = args[0];
  if (
    typeof first === 'object' &&
    first !== null &&
    'host' in first &&
    typeof first.host === 'string'
  )
    checkHost(first.host);
  else if (typeof first === 'number')
    checkHost(typeof args[1] === 'string' ? args[1] : 'localhost');
  return originalConnect.apply(this, args);
} as typeof originalConnect;

const originalCreateTransport = nodemailer.createTransport;
nodemailer.createTransport = ((
  ...args: Parameters<typeof originalCreateTransport>
) => {
  const transport = originalCreateTransport(...args);
  const rejectSmtp = () => {
    smtpRequests += 1;
    throw new Error('Seed network proof blocked an SMTP request');
  };
  transport.sendMail = rejectSmtp;
  transport.verify = rejectSmtp;
  return transport;
}) as typeof originalCreateTransport;

process.on('exit', () => {
  appendFileSync(
    reportPath,
    `${JSON.stringify({ pid: process.pid, externalRequests, smtpRequests, localRequests })}\n`,
  );
});
