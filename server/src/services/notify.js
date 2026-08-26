import Notification from '../models/Notification.js';
import Organisation from '../models/Organisation.js';
import User from '../models/User.js';
import { enqueue } from './mail/outbox.js';
import { renderNudgeEmail, renderWorkflowEmail } from './mail/templates.js';

/**
 * Single fan-out point for workflow notifications: the in-app bell and the
 * email outbox are written from the same call so the two channels cannot
 * drift. Pass `mail` to also send email; omit it for in-app only.
 *
 * mail: { event: 'submitted'|'awaiting'|'resubmitted'|'step_approved'
 *                |'approved'|'rejected'|'returned'|'nudge', key?: string }
 *
 * Returns the number of people reached, which the nudge endpoint reports back
 * so the sender knows whether anyone was actually chased.
 */

async function organisationContext(instance) {
  if (!instance?.organisation) return { name: '', replyTo: '' };
  const organisation = await Organisation.findById(instance.organisation).select('name contactEmail');
  return { name: organisation?.name || '', replyTo: organisation?.contactEmail || '' };
}

async function queueEmails(users, message, instance, mail) {
  const recipients = users.filter((u) => u.email);
  if (!recipients.length) return;

  const { name: organisationName, replyTo } = await organisationContext(instance);
  // Occurrence counter: without it, an approve → return → approve cycle on
  // the same request would collide on the dedupe key and drop the second mail.
  const occurrence = instance?.history?.length ?? 0;

  const rows = recipients.map((user) => {
    // A reminder is not a workflow event — it says who is waiting and for how
    // long, and carries the sender's note — so it gets its own template.
    const { subject, html, text } =
      mail.event === 'nudge'
        ? renderNudgeEmail({
            recipientName: user.name,
            organisationName,
            instance,
            fromName: mail.fromName,
            note: mail.note,
            waitingDays: mail.waitingDays,
          })
        : renderWorkflowEmail({
            recipientName: user.name,
            organisationName,
            message,
            instance,
            event: mail.event,
          });
    return {
      organisation: instance?.organisation ?? null,
      to: user.email,
      toName: user.name,
      // The mailbox stays ours; only the display name is the organisation's.
      fromName: organisationName || undefined,
      replyTo,
      subject,
      html,
      text,
      instance: instance?._id,
      dedupeKey: mail.key
        ? `${mail.key}:${user._id}`
        : `${instance?._id}:${mail.event}:${user._id}:${occurrence}`,
    };
  });

  await enqueue(rows);
}

async function dispatch(users, message, instance, mail) {
  if (!users.length) return 0;

  await Notification.insertMany(
    users.map((user) => ({
      user: user._id,
      organisation: instance?.organisation ?? null,
      message,
      instance: instance?._id,
      reference: instance?.reference,
    }))
  );

  // Email must never break the workflow action that triggered it.
  if (mail?.event || mail?.key) {
    try {
      await queueEmails(users, message, instance, mail);
    } catch (err) {
      console.error('Failed to queue notification email:', err.message);
    }
  }
  return users.length;
}

export async function notifyUsers(userIds, message, instance, mail) {
  const ids = [...new Set((userIds || []).map(String))];
  if (!ids.length) return 0;
  const users = await User.find({ _id: { $in: ids }, active: true }).select('name email');
  return dispatch(users, message, instance, mail);
}

export async function notifyRoles(roleIds, message, instance, excludeUserId, mail) {
  if (!roleIds?.length) return 0;
  const users = await User.find({
    role: { $in: roleIds },
    ...(instance?.organisation ? { organisation: instance.organisation } : {}),
    active: true,
    ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {}),
  }).select('name email');
  return dispatch(users, message, instance, mail);
}
