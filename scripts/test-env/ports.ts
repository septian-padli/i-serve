import net from 'node:net';
import { TestEnvError } from './types';
import type { TestEnvConfig, TestEnvPorts } from './types';

type AvailabilityProbe = (port: number) => boolean | Promise<boolean>;

const REQUIRED_PORTS = 3;
const LOOPBACK = '127.0.0.1';

export function isDevelopmentPort(
  config: TestEnvConfig,
  port: number,
): boolean {
  return config.developmentPorts.includes(port);
}

export function isPortAvailable(port: number): Promise<boolean> {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return Promise.resolve(false);
  }
  const { promise, resolve: resolveAvailable } =
    Promise.withResolvers<boolean>();
  const server = net.createServer();
  server.unref();
  server.once('error', () => resolveAvailable(false));
  server.listen({ port, host: LOOPBACK, exclusive: true }, () => {
    server.close(() => resolveAvailable(true));
  });
  return promise;
}

async function available(
  probe: AvailabilityProbe,
  port: number,
): Promise<boolean> {
  try {
    return await probe(port);
  } catch {
    return false;
  }
}

export async function findAvailablePorts(
  config: TestEnvConfig,
  options: { isAvailable?: AvailabilityProbe } = {},
): Promise<TestEnvPorts> {
  const probe = options.isAvailable ?? isPortAvailable;
  const found: number[] = [];
  for (
    let port = config.portRange.start;
    port <= config.portRange.end;
    port += 1
  ) {
    if (isDevelopmentPort(config, port)) continue;
    if (!(await available(probe, port))) continue;
    found.push(port);
    if (found.length === REQUIRED_PORTS) {
      return { postgres: found[0], garageS3: found[1], garageAdmin: found[2] };
    }
  }
  throw new TestEnvError(
    `No ${REQUIRED_PORTS} free test environment ports in range ${config.portRange.start}-${config.portRange.end}. Free ports in that range or widen the range. Development ports are never used.`,
  );
}

function assertPortShape(ports: TestEnvPorts): number[] {
  const values = [ports.postgres, ports.garageS3, ports.garageAdmin];
  for (const [index, port] of values.entries()) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TestEnvError(
        `Test environment port at index ${index} must be an integer between 1 and 65535, got ${String(port)}`,
      );
    }
  }
  return values;
}

export async function assertPortsUsable(
  config: TestEnvConfig,
  ports: TestEnvPorts,
  options: { isAvailable?: AvailabilityProbe } = {},
): Promise<void> {
  const values = assertPortShape(ports);
  if (new Set(values).size !== values.length) {
    throw new TestEnvError(
      `Test environment ports must be distinct, got postgres=${ports.postgres}, garageS3=${ports.garageS3}, garageAdmin=${ports.garageAdmin}`,
    );
  }
  const { start, end } = config.portRange;
  for (const port of values) {
    if (port < start || port > end) {
      throw new TestEnvError(
        `Port ${port} is outside the test environment range ${start}-${end}`,
      );
    }
    if (isDevelopmentPort(config, port)) {
      throw new TestEnvError(
        `Port ${port} belongs to a development service and cannot be used by the test environment`,
      );
    }
  }
  const probe = options.isAvailable ?? isPortAvailable;
  for (const port of values) {
    if (!(await available(probe, port))) {
      throw new TestEnvError(
        `Port ${port} is already in use. Stop the process using it or let the test environment pick another port.`,
      );
    }
  }
}
