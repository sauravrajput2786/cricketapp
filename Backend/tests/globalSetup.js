import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

/** One MongoDB for the whole test run. Each test file uses its own database in it. */
export default async function globalSetup(project) {
  // Keep the data in memory where we can (Linux): creating indexes is very slow on some disks.
  const base = existsSync('/dev/shm') ? '/dev/shm' : tmpdir();
  const dbPath = await mkdtemp(path.join(base, 'krikbuzz-test-'));
  const mongo = await MongoMemoryServer.create({ instance: { dbPath, launchTimeout: 60_000 } });
  project.provide('mongoUri', mongo.getUri());
  return async () => {
    await mongo.stop({ doCleanup: false });
    await rm(dbPath, { recursive: true, force: true });
  };
}
