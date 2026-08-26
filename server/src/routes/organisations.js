import { Router } from 'express';
import bcrypt from 'bcryptjs';
import Organisation from '../models/Organisation.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import { requireAuth, requirePlatformAdmin } from '../middleware/auth.js';
import { createOrganisationAdmin, provisionOrganisation } from '../services/provisioning.js';
import { logAudit } from '../services/audit.js';
import { sendWelcomeEmail } from '../services/welcome.js';
import { notifyOrganisationApproved, notifyOrganisationRejected } from '../services/onboarding.js';
import { httpError } from '../services/errors.js';

const router = Router();
router.use(requireAuth, requirePlatformAdmin);

/**
 * Every tenant, review queue included. Each row carries the account that
 * registered it, since approving an organisation is really a decision about whether
 * the person asking speaks for it — a name and a slug are not enough to judge.
 */
router.get('/', async (req, res) => {
  const organisations = await Organisation.find().sort({ createdAt: 1 });
  const counts = await User.aggregate([
    { $match: { organisation: { $ne: null } } },
    { $group: { _id: '$organisation', count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

  // One query for the Super Admins of every organisation, rather than one per row.
  const adminRoles = await Role.find({ isSystem: true, name: 'Super Admin' }).select('_id organisation');
  const admins = await User.find({ role: { $in: adminRoles.map((r) => r._id) } })
    .select('name email organisation createdAt')
    .sort({ createdAt: 1 });
  const adminMap = new Map();
  for (const a of admins) {
    if (!adminMap.has(String(a.organisation))) adminMap.set(String(a.organisation), { name: a.name, email: a.email });
  }

  res.json({
    organisations: organisations.map((s) => ({
      _id: s._id,
      name: s.name,
      slug: s.slug,
      contactEmail: s.contactEmail,
      contactPhone: s.contactPhone,
      address: s.address,
      city: s.city,
      state: s.state,
      country: s.country,
      website: s.website,
      staffCount: s.staffCount,
      status: s.status,
      rejectionReason: s.rejectionReason,
      selfSignup: s.selfSignup,
      submittedAt: s.submittedAt,
      reviewedAt: s.reviewedAt,
      active: s.active,
      createdAt: s.createdAt,
      userCount: countMap.get(String(s._id)) || 0,
      admin: adminMap.get(String(s._id)) || null,
    })),
    pendingCount: organisations.filter((s) => s.status === 'pending').length,
  });
});

// Onboard an organisation: creates the tenant, its default roles, optionally the
// starter process templates, and its first Super Admin account.
router.post('/', async (req, res) => {
  const {
    name,
    slug,
    contactEmail = '',
    adminName,
    adminEmail,
    adminPassword,
    seedTemplates = true,
  } = req.body || {};

  if (!name?.trim() || !slug?.trim()) throw httpError(400, 'Organisation name and slug are required');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw httpError(400, 'Slug must be lowercase letters, digits and hyphens (e.g. northwind-trading)');
  }
  if (!adminName?.trim() || !adminEmail?.trim() || !adminPassword) {
    throw httpError(400, 'An initial Super Admin (name, email, password) is required');
  }
  const adminPassStr = String(adminPassword);
  if (adminPassStr.length < 8 || adminPassStr.length > 72) {
    throw httpError(400, 'Admin password must be between 8 and 72 characters');
  }
  if (await Organisation.findOne({ $or: [{ name: name.trim() }, { slug: slug.trim() }] })) {
    throw httpError(409, 'An organisation with this name or slug already exists');
  }
  if (await User.findOne({ email: String(adminEmail).toLowerCase().trim() })) {
    throw httpError(409, 'A user with this email already exists');
  }

  const organisation = await Organisation.create({ name: name.trim(), slug: slug.trim(), contactEmail: String(contactEmail).trim() });
  const roleMap = await provisionOrganisation(organisation, { seedTemplates: Boolean(seedTemplates) });
  const admin = await createOrganisationAdmin(organisation, roleMap, {
    name: adminName.trim(),
    email: String(adminEmail).toLowerCase().trim(),
    password: adminPassStr,
  });
  await sendWelcomeEmail(admin, adminPassStr, organisation);
  logAudit(req.user, 'organisations.create', 'organisation', organisation._id, { name: organisation.name, admin: admin.email }, organisation._id);
  res.status(201).json({
    organisation,
    admin: { id: admin._id, name: admin.name, email: admin.email, mustChangePassword: admin.mustChangePassword },
  });
});

router.put('/:id', async (req, res) => {
  const organisation = await Organisation.findById(req.params.id);
  if (!organisation) throw httpError(404, 'Organisation not found');
  const { name, contactEmail, active } = req.body || {};
  if (name !== undefined) {
    const clash = await Organisation.findOne({ name: name.trim(), _id: { $ne: organisation._id } });
    if (clash) throw httpError(409, 'An organisation with this name already exists');
    organisation.name = name.trim();
  }
  if (contactEmail !== undefined) organisation.contactEmail = String(contactEmail).trim();
  if (active !== undefined) organisation.active = Boolean(active);
  await organisation.save();
  logAudit(req.user, 'organisations.update', 'organisation', organisation._id, { name: organisation.name, active: organisation.active }, organisation._id);
  res.json({ organisation });
});

/**
 * Approve a self-registered organisation.
 *
 * This is the moment the tenant becomes real: the starter process templates
 * are laid down now rather than at registration, so an organisation that is never
 * approved leaves nothing behind but the record of having asked. Roles were
 * created at registration and `provisionOrganisation` is idempotent over them.
 */
router.post('/:id/approve', async (req, res) => {
  const organisation = await Organisation.findById(req.params.id);
  if (!organisation) throw httpError(404, 'Organisation not found');
  if (organisation.status === 'approved') throw httpError(409, 'This organisation is already approved');

  organisation.status = 'approved';
  organisation.rejectionReason = '';
  organisation.reviewedAt = new Date();
  organisation.reviewedBy = req.user._id;
  // An approval is also a reinstatement: an organisation turned down and then
  // approved must not stay locked out by a suspension nobody remembers.
  organisation.active = true;
  await organisation.save();

  await provisionOrganisation(organisation, { seedTemplates: Boolean(req.body?.seedTemplates ?? true) });
  await notifyOrganisationApproved(organisation);

  logAudit(req.user, 'organisations.approve', 'organisation', organisation._id, { name: organisation.name }, organisation._id);
  res.json({ organisation });
});

/**
 * Turn a registration down. The account and the organisation row survive — the
 * reason has to be readable when its Super Admin next signs in, and a
 * decision reversed later should not mean registering from scratch.
 */
router.post('/:id/reject', async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) throw httpError(400, 'A reason is required so the organisation knows what to fix');
  if (reason.length > 500) throw httpError(400, 'Reason must be 500 characters or fewer');

  const organisation = await Organisation.findById(req.params.id);
  if (!organisation) throw httpError(404, 'Organisation not found');
  if (organisation.status === 'approved') {
    throw httpError(409, 'This organisation is already approved. Suspend it instead of rejecting it.');
  }

  organisation.status = 'rejected';
  organisation.rejectionReason = reason;
  organisation.reviewedAt = new Date();
  organisation.reviewedBy = req.user._id;
  await organisation.save();

  await notifyOrganisationRejected(organisation);

  logAudit(req.user, 'organisations.reject', 'organisation', organisation._id, { name: organisation.name, reason }, organisation._id);
  res.json({ organisation });
});

// Rescue hatch: reset an organisation user's password (e.g. a locked-out Super
// Admin) without granting the platform any access to organisation data.
router.post('/:id/reset-user-password', async (req, res) => {
  const { email, password } = req.body || {};
  const passStr = String(password || '');
  if (!email || passStr.length < 8 || passStr.length > 72) {
    throw httpError(400, 'Email and a password between 8 and 72 characters are required');
  }
  const organisation = await Organisation.findById(req.params.id);
  if (!organisation) throw httpError(404, 'Organisation not found');
  const user = await User.findOne({ email: String(email).toLowerCase().trim(), organisation: organisation._id });
  if (!user) throw httpError(404, 'No user with this email in this organisation');
  user.passwordHash = await bcrypt.hash(passStr, 10);
  user.mustChangePassword = true;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();
  logAudit(req.user, 'organisations.reset_user_password', 'user', user._id, { email: user.email }, organisation._id);
  res.json({ ok: true });
});

export default router;
