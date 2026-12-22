import net from 'node:net';

export interface TestSmtpServer {
  host: string;
  port: number;
  close: () => Promise<void>;
  unref: () => void;
}

/**
 * Process-local SMTP stub for tests.
 *
 * It speaks enough SMTP for nodemailer's `verify()` and `sendMail()`. The
 * preload wrapper starts it for direct `bun test` invocations; the suite
 * runner starts it once and passes the resulting endpoint to worker processes.
 */
export async function startTestSmtpServer(): Promise<TestSmtpServer> {
  const server = net.createServer((socket) => {
    socket.setEncoding('utf8');
    socket.write('220 localhost ESMTP i-serve test stub\r\n');

    let buffer = '';
    let inData = false;
    let authStage: 'none' | 'plain' | 'login-user' | 'login-password' = 'none';

    const reply = (line: string) => {
      if (!socket.destroyed) socket.write(`${line}\r\n`);
    };

    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let newline = buffer.indexOf('\r\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 2);
        newline = buffer.indexOf('\r\n');

        if (inData) {
          if (line === '.') {
            inData = false;
            reply('250 2.0.0 OK queued as test-stub');
          }
          continue;
        }

        if (authStage === 'plain') {
          authStage = 'none';
          reply('235 2.7.0 Authentication successful');
          continue;
        }
        if (authStage === 'login-user') {
          authStage = 'login-password';
          reply('334 UGFzc3dvcmQ6');
          continue;
        }
        if (authStage === 'login-password') {
          authStage = 'none';
          reply('235 2.7.0 Authentication successful');
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          reply('250-localhost');
          reply('250-AUTH PLAIN LOGIN');
          reply('250 OK');
        } else if (upper.startsWith('AUTH PLAIN')) {
          reply('235 2.7.0 Authentication successful');
        } else if (upper.startsWith('AUTH LOGIN')) {
          authStage = 'login-user';
          reply('334 VXNlcm5hbWU6');
        } else if (
          upper.startsWith('MAIL FROM') ||
          upper.startsWith('RCPT TO')
        ) {
          reply('250 2.1.0 OK');
        } else if (upper === 'DATA') {
          inData = true;
          reply('354 End data with <CR><LF>.<CR><LF>');
        } else if (upper === 'RSET' || upper === 'NOOP') {
          reply('250 OK');
        } else if (upper === 'QUIT') {
          reply('221 2.0.0 Bye');
          socket.end();
        } else {
          reply('250 OK');
        }
      }
    });

    socket.on('error', () => {
      // The stub never surfaces transport noise to tests.
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw new Error('Test SMTP stub did not bind to a TCP port');
  }

  return {
    host: '127.0.0.1',
    port: address.port,
    unref: () => server.unref(),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
