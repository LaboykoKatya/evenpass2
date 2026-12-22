import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const ROLES = ['buyer', 'organizer', 'controller', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Акаунт, створений через Google, пароля не має
    passwordHash: { type: String, required() { return !this.googleId; }, select: false },
    // Постійний ідентифікатор акаунта Google (поле sub у токені)
    googleId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ROLES, default: 'buyer' },
    city: { type: String, trim: true, default: '' },
    isBlocked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.methods.checkPassword = function (password) {
  return this.passwordHash ? bcrypt.compare(password, this.passwordHash) : false;
};

userSchema.statics.hashPassword = function (password) {
  return bcrypt.hash(password, 10);
};

userSchema.methods.toPublic = function () {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    city: this.city,
    isBlocked: this.isBlocked,
    createdAt: this.createdAt,
  };
};

export default mongoose.model('User', userSchema);
