import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createConnection, type AddressInfo } from 'node:net';
import type { RawData } from 'ws';
import { WebSocket, WebSocketServer } from 'ws';

const ALLOWED_ORIGIN = 'http://127.0.0.1:3000';
const MAX_PAYLOAD_BYTES = 1024;
const TEST_TIMEOUT_MS = 15_000;

let server: WebSocketServer;
let port: number;
const clients = new Set<WebSocket>();
const serverSockets: WebSocket[] = [];

function waitOpen(socket: WebSocket): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  socket.once('open', resolve);
  socket.once('error', reject);
  return promise;
}

function waitMessage(
  socket: WebSocket,
): Promise<{ data: RawData; isBinary: boolean }> {
  const { promise, resolve, reject } = Promise.withResolvers<{
    data: RawData;
    isBinary: boolean;
  }>();
  socket.once('message', (data, isBinary) => resolve({ data, isBinary }));
  socket.once('error', reject);
  return promise;
}

function waitClose(socket: WebSocket): Promise<number> {
  const { promise, resolve } = Promise.withResolvers<number>();
  socket.once('close', (code) => resolve(code));
  return promise;
}

function frameByteLength(data: RawData): number {
  if (Array.isArray(data)) {
    return data.reduce((total, chunk) => total + chunk.byteLength, 0);
  }
  return data.byteLength;
}

function openClient(origin = ALLOWED_ORIGIN): WebSocket {
  // Bun's ws client ignores the top-level `origin` option, so set the handshake
  // header explicitly.
  return new WebSocket(`ws://127.0.0.1:${port}`, {
    headers: { origin },
  });
}

function rawUpgradeStatus(origin: string): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const socket = createConnection({ host: '127.0.0.1', port }, () => {
    socket.write(
      [
        'GET / HTTP/1.1',
        `Host: 127.0.0.1:${port}`,
        'Connection: Upgrade',
        'Upgrade: websocket',
        'Sec-WebSocket-Version: 13',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        `Origin: ${origin}`,
        '',
        '',
      ].join('\r\n'),
    );
  });
  let response = '';
  socket.on('data', (chunk) => {
    response += chunk.toString('utf8');
    const line = response.split('\r\n')[0];
    if (line) {
      socket.destroy();
      resolve(line);
    }
  });
  socket.on('error', reject);
  return promise;
}

beforeAll(async () => {
  server = new WebSocketServer({
    host: '127.0.0.1',
    port: 0,
    maxPayload: MAX_PAYLOAD_BYTES,
    verifyClient: ({ origin }, done) => {
      done(origin === ALLOWED_ORIGIN, 403, 'Forbidden');
    },
  });

  server.on('connection', (socket) => {
    clients.add(socket);
    serverSockets.push(socket);
    socket.on('close', () => clients.delete(socket));
    socket.on('message', (data, isBinary) => {
      // Bun's ws server does not enforce maxPayload itself, so the gateway
      // policy rejects an oversized frame explicitly.
      if (frameByteLength(data) > MAX_PAYLOAD_BYTES) {
        socket.close(1009, 'Frame too large');
        return;
      }
      socket.send(data, { binary: isBinary });
    });
  });

  const { promise, resolve, reject } = Promise.withResolvers<void>();
  server.once('listening', resolve);
  server.once('error', reject);
  await promise;
  port = (server.address() as AddressInfo).port;
}, TEST_TIMEOUT_MS);

afterAll(() => {
  for (const client of clients) {
    client.terminate();
  }
  // Bun's ws server close callback is not invoked; the listener is released
  // synchronously, so no callback wait is required.
  server.close();
}, TEST_TIMEOUT_MS);

describe('ws loopback gateway mechanics', () => {
  test(
    'round-trips a JSON text frame to a loopback client',
    async () => {
      const client = openClient();
      await waitOpen(client);

      const frame = { type: 'qa.echo', payload: { value: 7 } };
      client.send(JSON.stringify(frame));
      const message = await waitMessage(client);

      expect(message.isBinary).toBe(false);
      expect(JSON.parse(message.data.toString())).toEqual(frame);

      client.close();
      await waitClose(client);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'rejects a non-allowlisted origin before upgrading',
    async () => {
      const statusLine = await rawUpgradeStatus('http://203.0.113.7');

      expect(statusLine).toContain(' 403 ');
      expect(clients.size).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'drops the tracked connection when the client closes',
    async () => {
      const client = openClient();
      await waitOpen(client);

      const serverSocket = serverSockets.at(-1);
      expect(serverSocket).toBeDefined();
      const serverClosed = waitClose(serverSocket as WebSocket);

      const clientClosed = waitClose(client);
      client.close();
      await clientClosed;
      expect(await serverClosed).toBe(1000);
      expect(clients.size).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  test(
    'closes an oversized frame with code 1009 and cleans up',
    async () => {
      const client = openClient();
      await waitOpen(client);

      const closed = waitClose(client);
      client.send('x'.repeat(MAX_PAYLOAD_BYTES * 2));

      expect(await closed).toBe(1009);
      expect(clients.size).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
