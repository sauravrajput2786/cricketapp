import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
    chatBlockedAt: { type: Date, default: null },
    suspendedAt: { type: Date, default: null }, // can't sign in
    tokenVersion: { type: Number, default: 0 }, // going up makes every older token stop working
  },
  { timestamps: true, versionKey: false },
);

export const User = mongoose.model('User', userSchema);

export function publicUser(user) {
  return { id: String(user._id), email: user.email, name: user.name, role: user.role };
}
