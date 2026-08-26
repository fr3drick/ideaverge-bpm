import User from '../models/User.js';
import { enqueue } from './mail/outbox.js';
import {
  renderOnboardingApprovedEmail,
  renderOnboardingRejectedEmail,
  renderOnboardingReviewEmail,
  renderOnboardingSubmittedEmail,
} from './mail/templates.js';

/**
 * Email around the self-onboarding review loop.
 *
 * Like welcome.js, none of these throw: a mail problem must never roll back a
 * registration that was recorded, or an approval a platform admin has made.
 * The outbox row — or its absence — is the operational signal.
 *
 * Note the `organisation: null` on every message. The outbox skips mail for a
 * organisation that is not active, and an organisation under review is not yet a going
 * concern; tying these rows to it would silence exactly the messages that
 * have to get through. Nothing here carries organisation data anyway.
 */

const location = (organisation) =>
  [organisation.city, organisation.state, organisation.country].map((p) => String(p || '').trim()).filter(Boolean).join(', ');

/** Acknowledges the registration to the applicant. */
export async function notifyApplicationReceived(admin, organisation) {
  try {
    const { subject, html, text } = renderOnboardingSubmittedEmail({
      recipientName: admin.name,
      organisationName: organisation.name,
    });
    await enqueue([
      {
        organisation: null,
        to: admin.email,
        toName: admin.name,
        replyTo: organisation.contactEmail || '',
        subject,
        html,
        text,
        dedupeKey: `onboarding-submitted:${organisation._id}`,
      },
    ]);
  } catch (err) {
    console.error('Failed to queue onboarding acknowledgement:', err.message);
  }
}

/** Tells the platform team an application is waiting. */
export async function notifyPlatformReviewers(admin, organisation) {
  try {
    const reviewers = await User.find({ isPlatformAdmin: true, active: true }).select('name email');
    if (!reviewers.length) return;
    const { subject, html, text } = renderOnboardingReviewEmail({
      organisationName: organisation.name,
      adminName: admin.name,
      adminEmail: admin.email,
      contactEmail: organisation.contactEmail,
      location: location(organisation),
    });
    await enqueue(
      reviewers.map((reviewer) => ({
        organisation: null,
        to: reviewer.email,
        toName: reviewer.name,
        subject,
        html,
        text,
        dedupeKey: `onboarding-review:${organisation._id}:${reviewer._id}`,
      }))
    );
  } catch (err) {
    console.error('Failed to queue platform review alert:', err.message);
  }
}

/** The go-live email, sent to every Super Admin the organisation has. */
export async function notifyOrganisationApproved(organisation) {
  try {
    const admins = await organisationAdmins(organisation);
    if (!admins.length) return;
    await enqueue(
      admins.map((admin) => {
        const { subject, html, text } = renderOnboardingApprovedEmail({
          recipientName: admin.name,
          organisationName: organisation.name,
        });
        return {
          organisation: null,
          to: admin.email,
          toName: admin.name,
          fromName: organisation.name,
          replyTo: organisation.contactEmail || '',
          subject,
          html,
          text,
          // Keyed on the review, so re-approving after a rejection mails again.
          dedupeKey: `onboarding-approved:${organisation._id}:${admin._id}:${organisation.reviewedAt?.getTime() ?? 0}`,
        };
      })
    );
  } catch (err) {
    console.error('Failed to queue approval email:', err.message);
  }
}

/** Explains a turned-down registration, with the reviewer's reason. */
export async function notifyOrganisationRejected(organisation) {
  try {
    const admins = await organisationAdmins(organisation);
    if (!admins.length) return;
    await enqueue(
      admins.map((admin) => {
        const { subject, html, text } = renderOnboardingRejectedEmail({
          recipientName: admin.name,
          organisationName: organisation.name,
          reason: organisation.rejectionReason,
        });
        return {
          organisation: null,
          to: admin.email,
          toName: admin.name,
          subject,
          html,
          text,
          dedupeKey: `onboarding-rejected:${organisation._id}:${admin._id}:${organisation.reviewedAt?.getTime() ?? 0}`,
        };
      })
    );
  } catch (err) {
    console.error('Failed to queue rejection email:', err.message);
  }
}

/**
 * The organisation's user-managing accounts. Found by permission rather than by
 * role name — role names are an organisation's to change, permissions are not.
 */
async function organisationAdmins(organisation) {
  return User.find({ organisation: organisation._id, active: true })
    .populate('role')
    .then((users) => users.filter((u) => (u.role?.permissions || []).includes('users.manage')));
}
