import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { allModels } from './models/index.js';

const LOCAL_DATA = path.resolve(import.meta.dirname, '../.data/mongo');

/** Connects to MONGODB_URI. Without one (local dev only), runs a MongoDB that saves to Backend/.data. */
export async function connectDb({ uri, production }) {
  let local = null;
  if (!uri) {
    if (production) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    await mkdir(LOCAL_DATA, { recursive: true });
    local = await MongoMemoryServer.create({
      instance: { dbPath: LOCAL_DATA, storageEngine: 'wiredTiger', launchTimeout: 60_000 },
    });
    uri = local.getUri('krikbuzz');
    console.log('No MONGODB_URI set: using a local MongoDB in Backend/.data');
  }
  await mongoose.connect(uri);
  // Build the unique indexes before taking traffic; they prevent duplicates.
  await Promise.all(allModels.map((model) => model.init()));

  return async function closeDb() {
    await mongoose.disconnect();
    await local?.stop({ doCleanup: false });
  };
}
