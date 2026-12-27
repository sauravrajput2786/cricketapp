import { HttpError } from '../errors.js';
import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/index.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

export function bucketFor(runs) {
  if (runs <= 5) return '0-5';
  return runs <= 10 ? '6-10' : '11+';
}

/** 10 points for the right bucket, 3 for the one next to it. */
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(runs)));
  return [10, 3, 0][distance];
}

const latestBall = (matchId) => Ball.findOne({ matchId }).sort({ seq: -1 }).lean();

/** True once the over has started, or can no longer be bowled. */
function isClosed(last, { game, innings, over }) {
  if (!last) return false;
  if (game !== last.game) return game < last.game;
  if (innings !== last.innings) return innings < last.innings;
  return last.inningsComplete || over <= last.over;
}

export const publicPrediction = ({ game, innings, over, bucket, status, overRuns, points }) => ({
  game, innings, over, bucket, status, overRuns, points,
});

export async function predict({ match, user, body }) {
  const { innings, over, bucket } = body ?? {};
  if (innings !== 1 && innings !== 2) throw new HttpError(400, 'innings must be 1 or 2');
  if (!Number.isInteger(over) || over < 0 || over >= match.maxOvers) {
    throw new HttpError(400, `over must be a whole number from 0 to ${match.maxOvers - 1}`);
  }
  if (!BUCKETS.includes(bucket)) throw new HttpError(400, `bucket must be one of ${BUCKETS.join(', ')}`);

  const last = await latestBall(match.id);
  const next = last ? last.nextOver : { game: 1, innings: 1, over: 0 };
  if (!next) throw new HttpError(409, 'There are no more overs to predict in this match');
  // Only the next over is open: not the one being bowled, and not later ones.
  // `game` is optional. The app sends it so a late click can't land in the next match.
  const isNext = innings === next.innings && over === next.over && (body.game ?? next.game) === next.game;
  const slot = { game: next.game, innings, over };
  const locked = () => new HttpError(409, 'This over has already started, so predictions are locked');
  if (!isNext) {
    if (isClosed(last, { ...slot, game: body.game ?? last?.game ?? 1 })) throw locked();
    throw new HttpError(409, 'You can only predict the next over');
  }

  let prediction;
  try {
    prediction = await Prediction.create({ matchId: match.id, ...slot, bucket, userId: user._id, userName: user.name });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'You have already predicted this over');
    throw err;
  }
  // Check again after saving: a ball bowled in between means this one was too late.
  if (isClosed(await latestBall(match.id), slot)) {
    await Prediction.deleteOne({ _id: prediction._id });
    throw locked();
  }
  return publicPrediction(prediction);
}

/**
 * Score every finished over that still has open predictions. Safe to run twice, and it also
 * picks up anything missed if the server stopped at a bad moment. Returns true if anything changed.
 */
export async function settle(matchId) {
  const last = await latestBall(matchId);
  const slots = await Prediction.aggregate([
    { $match: { matchId, status: 'pending' } },
    { $group: { _id: { game: '$game', innings: '$innings', over: '$over' } } },
  ]);
  let changed = false;
  for (const { _id: slot } of slots) {
    if (!isClosed(last, slot)) continue;
    const pending = { matchId, ...slot, status: 'pending' };
    const balls = await Ball.find({ matchId, ...slot }).sort({ seq: 1 }).lean();
    if (balls.length === 0) {
      // The innings ended before this over.
      await Prediction.updateMany(pending, { status: 'void' });
    } else if (balls.at(-1).overComplete || balls.at(-1).inningsComplete) {
      const overRuns = balls.reduce((sum, b) => sum + b.runs, 0);
      for (const bucket of BUCKETS) {
        await Prediction.updateMany({ ...pending, bucket }, { status: 'scored', overRuns, points: pointsFor(bucket, overRuns) });
      }
    } else continue;
    changed = true;
  }
  return changed;
}

/** The admin took back a ball. If it had ended an over or innings, open the predictions it had closed. */
export async function reopen({ matchId, game, innings, over, overComplete, inningsComplete }) {
  const slot = { matchId, game, innings };
  if (overComplete || inningsComplete) {
    await Prediction.updateMany({ ...slot, over, status: 'scored' }, { status: 'pending', points: 0, overRuns: null });
  }
  if (inningsComplete) await Prediction.updateMany({ ...slot, over: { $gt: over }, status: 'void' }, { status: 'pending' });
}

/** Cancels every open prediction, for a match that was stopped early. */
export async function voidPending(matchId) {
  await Prediction.updateMany({ matchId, status: 'pending' }, { status: 'void' });
}

export async function leaderboard(matchId, limit = 50) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: 'scored' } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
        predictions: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correct: -1, predictions: 1, _id: 1 } },
    { $limit: limit },
  ]);
  return rows.map(({ _id, ...row }, i) => ({ rank: i + 1, userId: String(_id), ...row }));
}

export async function myPredictions(matchId, userId) {
  const rows = await Prediction.find({ matchId, userId }).sort({ game: -1, innings: -1, over: -1 }).limit(20).lean();
  return rows.map(publicPrediction);
}
