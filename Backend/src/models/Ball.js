import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    game: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true }, // starts at 0, like the "0" in 0.4
    battingTeam: String,
    bowlingTeam: String,
    striker: String,
    nonStriker: String,
    bowler: String,
    outcome: { type: new mongoose.Schema({ type: { type: String }, runs: Number, kind: String, out: String }, { _id: false }), required: true },
    runs: Number,
    batRuns: Number,
    extras: Number,
    extraType: { type: String, default: null },
    legal: Boolean,
    wicket: Boolean,
    wicketKind: String, // bowled, caught... Balls from before this was added have none.
    playerOut: String,
    overComplete: Boolean,
    inningsComplete: Boolean,
    matchComplete: Boolean,
    score: mongoose.Schema.Types.Mixed, // scoreboard after this ball
    nextOver: mongoose.Schema.Types.Mixed, // the over fans can predict after this ball
    commentary: String, // added a moment after the ball
    createdAt: Date,
  },
  { versionKey: false },
);

// Two balls can never share a seq, even if two servers run at once.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, game: 1, innings: 1, over: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);

/** Shape sent to clients, for both the REST API and the WebSocket. */
export function publicBall({ _id, ...ball }) {
  return { type: 'ball', ...ball };
}
