import { ensureAdmin } from './auth.js';
import { loadConfig } from './config.js';
import { connectDb } from './db.js';
import { demoMatch } from './engine/demoMatch.js';
import { createMatchCentre } from './matchCentre.js';
import { seedTeams } from './services/teams.js';

const config = loadConfig();
const closeDb = await connectDb({ uri: config.mongoUri, production: config.production });
await ensureAdmin(config.admin);
await seedTeams();

const centre = createMatchCentre({ config, match: demoMatch });
await centre.matches.sync();
await centre.hub.warmUp();
centre.matches.watch();
centre.server.listen(config.port, () => {
  console.log(`Server ready on http://localhost:${config.port}`);
  console.log(`AI: ${config.llm.apiKey ? 'on' : 'off, using built-in text (no API key set)'}`);
  centre.leader.start();
});

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await centre.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
