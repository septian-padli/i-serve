'use strict';

/**
 * Browser/bundled-safe stand-in for `thread-stream`.
 *
 * pino requires `thread-stream` eagerly through `pino/lib/transport.js` even
 * when `pino.transport()` is never used. During `next dev` under Turbopack the
 * real package is externalized and its worker-thread binary cannot be resolved,
 * so pino fails to load and every route importing the logger returns 500.
 * This stub keeps the eager import satisfied; constructing a transport throws,
 * which is correct because this codebase never sends logs to a worker thread.
 */
module.exports = class ThreadStream {
  constructor() {
    throw new Error(
      'thread-stream is not available in the bundled server runtime',
    );
  }
};
