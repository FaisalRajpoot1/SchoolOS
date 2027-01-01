import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { pinoHttp } from 'pino-http';
import { expect, it, vi } from 'vitest';
import { loggerOptions } from './logger';

vi.mock('@/config/env', () => ({ env: { LOG_LEVEL: 'info' }, isProduction: true }));

it('never writes session tokens to the request log', async () => {
  let log = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      log += chunk;
      done();
    },
  });
  const logRequests = pinoHttp({ logger: pino(loggerOptions, stream) });
  const server = createServer((req, res) => {
    logRequests(req, res);
    res.setHeader('Set-Cookie', 'schoolos_rt=new-refresh-token');
    res.end();
  }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));

  await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/students`, {
    headers: { Authorization: 'Bearer access-token', Cookie: 'schoolos_rt=old-refresh-token' },
  });
  await new Promise((resolve) => server.close(resolve));

  expect(log).toContain('/students');
  expect(log).toContain('[hidden]');
  expect(log).not.toMatch(/access-token|old-refresh-token|new-refresh-token/);
});
