import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';

export interface ITwoFactor {
  enabled: boolean;
  secret?: string;
  recoveryCodes?: string[];
  enrolledAt?: Date;
}

// A Ray Site joining request: the employee picked their name and chose an email, password and
// phone. Cleared when a reviewer approves or rejects it.
export interface IJoinClaim {
  requestedAt: Date;
  deviceId: string;
  previousEmail: string;
}

// The person asked for their account to be deleted; cleared when withdrawn or carried out.
export interface IDeletionRequest {
  requestedAt: Date;
}

export interface IPushToken {
  token: string;
  platform: string;
  updatedAt: Date;
}

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  name: string;
  email: string;
  phone?: string;
  password: string;
  role: mongoose.Types.ObjectId; // Reference to Role model
  permissions?: string[];
  status?: string;
  lastLogin?: Date;
  failedLoginAttempts?: number;
  lockedUntil?: Date;
  passwordChangedAt?: Date;
  passwordHistory?: string[];
  twoFactor?: ITwoFactor;
  // The one phone the Ray Site app may sign in from (X-Device-Id); web sign-in is unaffected.
  boundDeviceId?: string;
  deviceBoundAt?: Date;
  // Set by an administrator: Ray Site may sign in from any phone (App Store review account).
  deviceLockExempt?: boolean;
  deletionRequest?: IDeletionRequest;
  joinedAt?: Date;
  joinClaim?: IJoinClaim;
  pushTokens?: IPushToken[];
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
  generateAuthToken(): string;
  generateRefreshToken(): string;
}

// TOTP enrolment. The shared secret and the recovery codes never leave the
// server on a normal read, so both are select:false and must be asked for
// explicitly by the 2FA controller.
const twoFactorSchema = new Schema<ITwoFactor>(
  {
    enabled: { type: Boolean, default: false },
    secret: { type: String, select: false },
    recoveryCodes: { type: [String], default: undefined, select: false },
    enrolledAt: { type: Date },
  },
  { _id: false }
);

const joinClaimSchema = new Schema<IJoinClaim>(
  {
    requestedAt: { type: Date, required: true },
    deviceId: { type: String, required: true },
    previousEmail: { type: String, required: true },
  },
  { _id: false }
);

const deletionRequestSchema = new Schema<IDeletionRequest>(
  {
    requestedAt: { type: Date, required: true },
  },
  { _id: false }
);

// FCM registration token of a phone that receives this user's push notifications.
const pushTokenSchema = new Schema<IPushToken>(
  {
    token: { type: String, required: true },
    platform: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, 'Please provide a name'],
      trim: true,
      maxlength: [50, 'Name cannot be more than 50 characters'],
    },
    email: {
      type: String,
      required: [true, 'Please provide an email'],
      unique: true,
      match: [
        /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/,
        'Please provide a valid email',
      ],
      lowercase: true,
    },
    // Login phone (OTP sign-in), E.164. Set by admins; see utils/phone.ts.
    phone: {
      type: String,
      trim: true,
      match: [/^\+[1-9]\d{7,14}$/, 'Phone must be in international format, e.g. +919876543210'],
    },
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't include password in query results
    },
    role: {
      type: Schema.Types.ObjectId,
      ref: 'Role',
      required: true
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'disabled', 'pending_approval'],
      default: 'active',
    },
    lastLogin: {
      type: Date,
    },
    // Brute-force counters, evaluated against SecurityPolicy on login.
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    lockedUntil: {
      type: Date,
      select: false,
    },
    passwordChangedAt: {
      type: Date,
    },
    // bcrypt hashes of superseded passwords, newest first, trimmed to the
    // policy's passwordHistoryCount on every change.
    passwordHistory: {
      type: [String],
      default: [],
      select: false,
    },
    twoFactor: {
      type: twoFactorSchema,
      default: () => ({ enabled: false }),
    },
    boundDeviceId: {
      type: String,
      select: false,
    },
    deviceBoundAt: {
      type: Date,
    },
    deviceLockExempt: {
      type: Boolean,
    },
    deletionRequest: {
      type: deletionRequestSchema,
      select: false,
    },
    joinedAt: {
      type: Date,
    },
    joinClaim: {
      type: joinClaimSchema,
      select: false,
    },
    // Newest first, at most 5 (see pushController); a token belongs to one user at a time.
    pushTokens: {
      type: [pushTokenSchema],
      default: undefined,
      select: false,
    },
  },
  { timestamps: true }
);

// One account per phone; users without a phone are not indexed.
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
// One account per phone handset; accounts without a bound device are not indexed. Always $unset the
// field rather than writing null, or the second null would collide.
userSchema.index({ boundDeviceId: 1 }, { unique: true, sparse: true });
// Open deletion requests; few users ever have one.
userSchema.index({ 'deletionRequest.requestedAt': 1 }, { sparse: true });
// Registering a push token takes it away from whoever else had it.
userSchema.index({ 'pushTokens.token': 1 }, { sparse: true });

// Hash password before saving
userSchema.pre('save', async function (next) {
  // Only hash the password if it's modified (or new)
  if (!this.isModified('password')) return next();

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error: any) {
    next(error);
  }
});

userSchema.pre('save', async function(next) {
  if (!this.isNew && this.isModified('role')) {
    const role = await mongoose.model('Role').findById(this.role);
    if (role?.name?.toLowerCase() === 'root') {
      const oldUser = await mongoose.model('User').findById(this._id).populate('role');
      if ((oldUser?.role as any)?.name?.toLowerCase() !== 'root') {
        return next(new Error('Cannot assign Root role to users'));
      }
    }
  }
  next();
});

userSchema.pre('findOneAndUpdate', async function(next) {
  const query = this.getQuery();
  const user = await this.model.findOne(query).populate('role');
  if ((user?.role as any)?.name?.toLowerCase() === 'root') {
    return next(new Error('Root user cannot be modified'));
  }
  next();
});

userSchema.pre('findOneAndDelete', async function(next) {
  const query = this.getQuery();
  const user = await this.model.findOne(query).populate('role');
  if ((user?.role as any)?.name?.toLowerCase() === 'root') {
    return next(new Error('Root user cannot be deleted'));
  }
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

// Generate JWT access token (short-lived)
userSchema.methods.generateAuthToken = function (): string {
  const secretKey = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_EXPIRES_IN || '15m';
  
  if (!secretKey) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  
  return jwt.sign(
    { 
      id: this._id.toString(),
      role: this.role,
      type: 'access'
    },
    secretKey,
    {
      expiresIn,
      // Unique per token: sessions store token hashes under unique indexes, and two logins in the
      // same second would otherwise produce identical tokens.
      jwtid: randomUUID()
    } as jwt.SignOptions
  );
};

// Generate JWT refresh token (long-lived)
userSchema.methods.generateRefreshToken = function (): string {
  const secretKey = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
  
  if (!secretKey) {
    throw new Error('JWT_SECRET environment variable is required');
  }
  
  return jwt.sign(
    { 
      id: this._id.toString(),
      type: 'refresh'
    },
    secretKey,
    {
      expiresIn,
      jwtid: randomUUID()
    } as jwt.SignOptions
  );
};

const User = mongoose.model<IUser>('User', userSchema);

export default User;