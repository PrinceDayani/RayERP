#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Skip validation if explicitly requested (e.g., during Docker/App Runner build)
if (process.env.SKIP_ENV_VALIDATION === 'true') {
  console.log('⏭️  Skipping environment validation (SKIP_ENV_VALIDATION=true)');
  process.exit(0);
}

const requiredEnvVars = [
  'MONGO_URI',
  'PORT',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'NODE_ENV',
  'CORS_ORIGIN',
  'FRONTEND_URL',
  'LOG_LEVEL'
];

function validateEnvironment() {
  console.log('🔍 Validating environment variables...\n');
  
  const missing = [];
  const invalid = [];
  
  for (const envVar of requiredEnvVars) {
    const value = process.env[envVar];
    
    if (!value) {
      missing.push(envVar);
      continue;
    }
    
    // Specific validations
    switch (envVar) {
      case 'PORT':
        if (isNaN(Number(value)) || Number(value) <= 0) {
          invalid.push(`${envVar}: must be a positive number`);
        }
        break;
      case 'NODE_ENV':
        if (!['development', 'production', 'test'].includes(value)) {
          invalid.push(`${envVar}: must be 'development', 'production', or 'test'`);
        }
        break;
      case 'LOG_LEVEL':
        if (!['error', 'warn', 'info', 'debug'].includes(value)) {
          invalid.push(`${envVar}: must be 'error', 'warn', 'info', or 'debug'`);
        }
        break;
      case 'MONGO_URI':
        if (!value.startsWith('mongodb://') && !value.startsWith('mongodb+srv://')) {
          invalid.push(`${envVar}: must be a valid MongoDB connection string`);
        }
        break;
      case 'CORS_ORIGIN':
      case 'FRONTEND_URL':
        if (!value.startsWith('http://') && !value.startsWith('https://')) {
          invalid.push(`${envVar}: must be a valid URL starting with http:// or https://`);
        }
        break;
    }
  }

  // Optional: Firebase project for SMS sign-in; without it phone login uses the email code only
  if (!process.env.FIREBASE_PROJECT_ID) {
    console.warn('⚠️  FIREBASE_PROJECT_ID not set: SMS sign-in is off (email codes and passwords still work).\n');
  }

  // Optional: Firebase service-account key (JSON) for push notifications to the Ray Site app
  const pushKey = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!pushKey) {
    console.warn('⚠️  FIREBASE_SERVICE_ACCOUNT not set: push notifications are off (the app still checks every minute while open).\n');
  } else {
    try {
      JSON.parse(pushKey);
    } catch {
      console.warn('⚠️  FIREBASE_SERVICE_ACCOUNT is not valid JSON: push notifications are off.\n');
    }
  }

  // Optional: the shared joining login for new Ray Site users
  if (!process.env.JOIN_EMAIL || !process.env.JOIN_PASSWORD) {
    console.warn('⚠️  JOIN_EMAIL / JOIN_PASSWORD not set: Ray Site joining is off.\n');
  }

  // Optional: lets the Ray Site publish script upload new app versions for in-app updates
  if (!process.env.APP_PUBLISH_TOKEN) {
    console.warn('⚠️  APP_PUBLISH_TOKEN not set: new app versions cannot be published for in-app updates.\n');
  }

  // Optional: SMTP sends the email login code (SMS OTP fallback) and invoices
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('⚠️  SMTP_USER / SMTP_PASS not set: email login codes cannot be sent.\n');
  }

  if (missing.length > 0) {
    console.error('❌ Missing required environment variables:');
    missing.forEach(envVar => console.error(`   - ${envVar}`));
    console.error('');
  }
  
  if (invalid.length > 0) {
    console.error('❌ Invalid environment variable values:');
    invalid.forEach(error => console.error(`   - ${error}`));
    console.error('');
  }
  
  if (missing.length > 0 || invalid.length > 0) {
    console.error('Please check your .env file and fix the issues above.');
    process.exit(1);
  }

  // Optional, but the format must be right when supplied: an unusable key would
  // otherwise only surface when a user tries to enrol in two-factor auth.
  const twoFactorKey = process.env.TWO_FACTOR_ENCRYPTION_KEY;
  if (!twoFactorKey) {
    console.warn('⚠️  TWO_FACTOR_ENCRYPTION_KEY is not set - two-factor authentication will be unavailable.');
  } else {
    const decoded = /^[0-9a-fA-F]{64}$/.test(twoFactorKey)
      ? Buffer.from(twoFactorKey, 'hex')
      : Buffer.from(twoFactorKey, 'base64');

    if (decoded.length !== 32) {
      console.error('❌ TWO_FACTOR_ENCRYPTION_KEY must decode to exactly 32 bytes (hex or base64).');
      console.error('   Generate one with: openssl rand -hex 32');
      process.exit(1);
    }
  }

  // Optional business timezone for calendar-day boundaries; defaults to Asia/Kolkata.
  const appTimezone = process.env.APP_TIMEZONE;
  if (appTimezone) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: appTimezone });
    } catch {
      console.error(`❌ APP_TIMEZONE "${appTimezone}" is not a valid IANA timezone (e.g. Asia/Kolkata).`);
      process.exit(1);
    }
  }

  // Optional: days of backup files to keep; defaults to 14.
  const retentionDays = process.env.BACKUP_RETENTION_DAYS;
  if (retentionDays && !/^[1-9]\d*$/.test(retentionDays)) {
    console.error(`❌ BACKUP_RETENTION_DAYS "${retentionDays}" must be a positive whole number of days.`);
    process.exit(1);
  }

  // Backups are written to BACKUP_DIR (default: the /app/storage volume). Warn only: the API runs
  // without it, but the nightly backup will fail until the directory can be written.
  const backupDir = path.resolve(process.env.BACKUP_DIR || '/app/storage/backups');
  let existingDir = backupDir;
  while (!fs.existsSync(existingDir) && path.dirname(existingDir) !== existingDir) {
    existingDir = path.dirname(existingDir);
  }
  try {
    fs.accessSync(existingDir, fs.constants.W_OK);
  } catch {
    console.warn(`⚠️  BACKUP_DIR ${backupDir} is not writable by this process: database backups will fail.\n`);
  }

  console.log('✅ All environment variables are properly configured!');
  console.log(`📊 Environment: ${process.env.NODE_ENV}`);
  console.log(`🚀 Port: ${process.env.PORT}`);
  console.log(`📝 Log Level: ${process.env.LOG_LEVEL}`);
  console.log('');
}

// Load environment variables
require('dotenv').config();

validateEnvironment();