import mongoose from 'mongoose';
import { Ball } from './Ball.js';
import { Match, Team } from './Match.js';
import { User } from './User.js';

const { Schema } = mongoose;
const WEEK = 7 * 24 * 60 * 60;

const predictionSchema = new Schema(
  {
    matchId: { type: String, required: true },
    game: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    userName: { type: String, required: true },
    bucket: { type: String, required: true },
    status: { type: String, enum: ['pending', 'scored', 'void'], default: 'pending' },
    overRuns: { type: Number, default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);
// One prediction per fan per over, enforced by the database.
predictionSchema.index({ matchId: 1, userId: 1, game: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, status: 1, game: 1, innings: 1, over: 1 });
export const Prediction = mongoose.model('Prediction', predictionSchema);

const chatSchema = new Schema(
  {
    matchId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    userName: { type: String, required: true },
    role: String,
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, expires: WEEK },
  },
  { versionKey: false },
);
chatSchema.index({ matchId: 1, createdAt: -1 });
export const ChatMessage = mongoose.model('ChatMessage', chatSchema);

const summarySchema = new Schema(
  {
    matchId: { type: String, required: true },
    game: { type: Number, required: true },
    innings: { type: Number, required: true },
    team: String,
    headline: String,
    highlights: [String],
    createdAt: { type: Date, default: Date.now, expires: WEEK },
  },
  { versionKey: false },
);
summarySchema.index({ matchId: 1, game: 1, innings: 1 }, { unique: true });
export const InningsSummary = mongoose.model('InningsSummary', summarySchema);

// One row with the commentary lines written by the AI. See services/phraseBook.js.
const linesSchema = new Schema({ _id: String, lines: Schema.Types.Mixed, updatedAt: Date }, { versionKey: false });
export const CommentaryLines = mongoose.model('CommentaryLines', linesSchema);

const pushSchema = new Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    matchId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true, versionKey: false },
);
pushSchema.index({ matchId: 1 });
export const PushSubscription = mongoose.model('PushSubscription', pushSchema);

export const allModels = [User, Match, Team, Ball, Prediction, ChatMessage, InningsSummary, CommentaryLines, PushSubscription];
