import Organisation from '../models/Organisation.js';
import { enqueue } from './mail/outbox.js';
import { renderWelcomeEmail } from './mail/templates.js';

/**
 * Queues the welcome email for an account an administrator just created.
 *
 * Called from both provisioning paths — an organisation admin adding a user, and
 * the platform onboarding an organisation's first Super Admin — so a new account
 * always reaches its owner the same way.
 *
 * Never throws: a mail problem must not roll back an account that was
 * created successfully. The outbox row is the operational signal.
 */
export async function sendWelcomeEmail(user, tempPassword, organisation) {
  try {
    let name = organisation?.name;
    let replyTo = organisation?.contactEmail;
    if (name === undefined && user.organisation) {
      const doc = await Organisation.findById(user.organisation).select('name contactEmail');
      name = doc?.name || '';
      replyTo = doc?.contactEmail || '';
    }

    const { subject, html, text } = renderWelcomeEmail({
      recipientName: user.name,
      organisationName: name || '',
      email: user.email,
      tempPassword,
      mustChangePassword: user.mustChangePassword,
    });

    await enqueue([
      {
        organisation: user.organisation ?? null,
        to: user.email,
        toName: user.name,
        fromName: name || undefined,
        replyTo: replyTo || '',
        subject,
        html,
        text,
        // One per account: re-running provisioning cannot re-send credentials.
        dedupeKey: `welcome:${user._id}`,
      },
    ]);
  } catch (err) {
    console.error('Failed to queue welcome email:', err.message);
  }
}
