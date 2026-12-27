import { demoMatch } from '../engine/demoMatch.js';
import { HttpError } from '../errors.js';
import { Team } from '../models/Match.js';

const PLAYERS = 11;
const MAX_NAME = 40;

const publicTeam = (t) => ({ id: String(t._id), name: t.name, players: t.players });

function cleanName(value, what) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new HttpError(400, `${what} is required`);
  if (name.length > MAX_NAME) throw new HttpError(400, `${what} can have at most ${MAX_NAME} characters`);
  return name;
}

function readTeam(body) {
  const name = cleanName(body?.name, 'Team name');
  if (!Array.isArray(body.players) || body.players.length !== PLAYERS) {
    throw new HttpError(400, `A team needs exactly ${PLAYERS} players`);
  }
  const players = body.players.map((p) => cleanName(p, 'Player name'));
  if (new Set(players.map((p) => p.toLowerCase())).size !== PLAYERS) throw new HttpError(400, 'Two players have the same name');
  return { name, nameKey: name.toLowerCase(), players };
}

function nameTaken(err) {
  return err.code === 11000 ? new HttpError(409, 'There is already a team with this name') : err;
}

export async function listTeams() {
  return (await Team.find().sort({ nameKey: 1 }).lean()).map(publicTeam);
}

export async function createTeam(body) {
  const team = readTeam(body);
  return publicTeam(await Team.create(team).catch((err) => Promise.reject(nameTaken(err))));
}

export async function updateTeam(id, body) {
  const team = await Team.findByIdAndUpdate(id, readTeam(body), { returnDocument: 'after' })
    .lean()
    .catch((err) => Promise.reject(nameTaken(err)));
  if (!team) throw new HttpError(404, 'Team not found');
  return publicTeam(team);
}

export async function deleteTeam(id) {
  const { deletedCount } = await Team.deleteOne({ _id: id });
  if (!deletedCount) throw new HttpError(404, 'Team not found');
}

/** Gives a new site two teams to start with. */
export async function seedTeams() {
  if (await Team.exists({})) return;
  for (const { name, players } of demoMatch.teams) {
    await createTeam({ name, players }).catch((err) => {
      if (err.status !== 409) throw err; // another server added it first
    });
  }
}
