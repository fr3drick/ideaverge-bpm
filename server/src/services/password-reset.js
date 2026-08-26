import crypto from 'node:crypto';
import PasswordReset from '../models/PasswordReset.js';
import Organisation from '../models/Organisation.js';
import { enqueue } from './mail/outbox.js';
import { renderPasswordResetEmail } from './mail/templates.js';

const TTL_MINUTES = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 45);

/** Tokens are compared by hash, never by the raw value we emailed. */
export function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

/**
 * Issues a reset token for a user and queues the email.
 * Any outstanding tokens for that user are burned first, so a second
 * request invalidates the link from the first.
 */
export async function issueReset(user, { ip = '' } = {}) {
  await PasswordReset.updateMany(
    { user: user._id, usedAt: null },
    { $set: { usedAt: new Date() } }
  );

  const raw = crypto.randomBytes(32).toString('hex');
  const reset = await PasswordReset.create({
    user: user._id,
    organisation: user.organisation?._id ?? user.organisation ?? null,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + TTL_MINUTES * 60 * 1000),
    requestedIp: ip,
  });

  let organisationName = '';
  let replyTo = '';
  if (reset.organisation) {
    const organisation = await Organisation.findById(reset.organisation).select('name contactEmail');
    organisationName = organisation?.name || '';
    replyTo = organisation?.contactEmail || '';
  }

  const base = (process.env.APP_BASE_URL || 'http://localhost:4200').replace(/\/+$/, '');
  const { subject, html, text } = renderPasswordResetEmail({
    recipientName: user.name,
    organisationName,
    url: `${base}/reset-password/${raw}`,
    ttlMinutes: TTL_MINUTES,
  });

  await enqueue([
    {
      organisation: reset.organisation,
      to: user.email,
      toName: user.name,
      fromName: organisationName || undefined,
      replyTo,
      subject,
      html,
      text,
      // One row per reset request, so a retry cannot fan out extra links.
      dedupeKey: `password-reset:${reset._id}`,
    },
  ]);

  return reset;
}

/**
 * Resolves a raw token to its unused, unexpired record.
 * Returns null for anything invalid — callers must not distinguish between
 * "unknown", "already used" and "expired" in what they tell the caller.
 */
export async function consumeToken(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const reset = await PasswordReset.findOne({ tokenHash: hashToken(raw) }).populate({
    path: 'user',
    populate: { path: 'organisation' },
  });
  if (!reset || reset.usedAt) return null;
  if (reset.expiresAt.getTime() < Date.now()) return null;
  return reset;
}

export { TTL_MINUTES };
