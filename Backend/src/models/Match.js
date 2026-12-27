import mongoose from 'mongoose';

const { Schema } = mongoose;

/** A team the admin can pick for a match. */
const teamSchema = new Schema(
  { name: { type: String, required: true }, nameKey: { type: String, required: true, unique: true }, players: [String] },
  { timestamps: true, versionKey: false },
);
export const Team = mongoose.model('Team', teamSchema);

/** Matches made by the admin. The demo match also has a row, used only for its chat setting. */
const matchSchema = new Schema(
  {
    _id: String,
    // A copy of both teams, so later team changes can't alter a match.
    teams: { type: [Schema.Types.Mixed], default: [] },
    batsFirst: { type: Number, enum: [0, 1], default: 0 }, // index in `teams`
    maxOvers: Number,
    status: { type: String, enum: ['upcoming', 'live', 'finished'], default: 'upcoming' },
    auto: { type: Boolean, default: true }, // false: only the admin adds balls
    chatOpen: { type: Boolean, default: true },
    undone: { type: [Number], default: [] }, // seq of every ball the admin took back
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true, versionKey: false },
);
export const Match = mongoose.model('Match', matchSchema);
