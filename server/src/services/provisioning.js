import bcrypt from 'bcryptjs';
import Role from '../models/Role.js';
import Organisation from '../models/Organisation.js';
import User from '../models/User.js';
import ProcessDefinition from '../models/ProcessDefinition.js';

// Defaults given to every newly onboarded organisation. All of it is editable
// afterwards from the organisation's own admin UI (except the Super Admin role).

export const DEFAULT_ROLES = [
  {
    name: 'Super Admin',
    description: 'Account administration only — manages users and roles, no access to processes',
    permissions: ['users.manage', 'roles.manage'],
    isSystem: true,
  },
  {
    name: 'Owner',
    description: 'Business owner',
    permissions: ['instances.initiate', 'instances.act', 'instances.view_all', 'definitions.manage', 'audit.view', 'email.view'],
  },
  {
    name: 'Director',
    description: 'Board or executive director',
    permissions: ['instances.initiate', 'instances.act', 'instances.view_all', 'audit.view', 'email.view'],
  },
  {
    name: 'Manager',
    description: 'Department or line manager',
    permissions: ['instances.initiate', 'instances.act', 'instances.view_all', 'definitions.manage', 'audit.view'],
  },
  {
    name: 'Admin',
    description: 'Operations and office administration',
    permissions: ['instances.initiate', 'instances.act', 'instances.view_all', 'definitions.manage'],
  },
  {
    name: 'Employee',
    description: 'Raises requests and acts on steps assigned to them',
    permissions: ['instances.initiate', 'instances.act'],
  },
];

/**
 * The starter processes every new organisation gets.
 *
 * Chosen because they are the approvals almost every business already runs on
 * email: time off, spending, expenses, travel and facilities. They are meant
 * to be edited in the designer rather than used verbatim — the point is that a
 * new tenant has something working on day one instead of a blank canvas.
 */
export function defaultTemplates(roleMap) {
  const ids = (...names) => names.map((n) => roleMap[n]._id);
  return [
    {
      name: 'Leave Request',
      key: 'LR',
      category: 'People',
      description: 'Annual leave, sick leave and other time off.',
      fields: [
        { key: 'leave_type', label: 'Type of leave', type: 'select', required: true, options: ['Annual', 'Sick', 'Unpaid', 'Compassionate', 'Parental'] },
        { key: 'start_date', label: 'Start date', type: 'date', required: true },
        { key: 'end_date', label: 'End date', type: 'date', required: true },
        { key: 'reason', label: 'Reason', type: 'textarea', required: true, placeholder: 'Why do you need this leave?' },
        { key: 'handover', label: 'Handover arrangements', type: 'textarea', required: false, placeholder: 'Who covers your work while you are away?' },
      ],
      steps: [
        { name: 'Manager approval', approverRoles: ids('Manager'), instructions: 'Check leave balance and handover cover.' },
        { name: 'HR review', approverRoles: ids('Admin') },
      ],
    },
    {
      name: 'Purchase Requisition',
      key: 'PR',
      category: 'Finance',
      description: 'Request to buy goods or services.',
      fields: [
        { key: 'item', label: 'Item / service', type: 'text', required: true },
        { key: 'supplier', label: 'Preferred supplier', type: 'text', required: false },
        { key: 'quantity', label: 'Quantity', type: 'number', required: true },
        { key: 'estimated_cost', label: 'Estimated total cost', type: 'number', required: true },
        { key: 'urgency', label: 'Urgency', type: 'select', required: true, options: ['Low', 'Medium', 'High'] },
        { key: 'justification', label: 'Justification', type: 'textarea', required: true },
      ],
      steps: [
        { name: 'Manager approval', approverRoles: ids('Manager') },
        { name: 'Finance review', approverRoles: ids('Admin'), instructions: 'Check the budget line and supplier terms.' },
        { name: 'Director sign-off', approverRoles: ids('Director', 'Owner'), instructions: 'Confirm budget availability.' },
      ],
    },
    {
      name: 'Expense Claim',
      key: 'EC',
      category: 'Finance',
      description: 'Reimbursement for money already spent.',
      fields: [
        { key: 'expense_date', label: 'Date of expense', type: 'date', required: true },
        { key: 'category', label: 'Category', type: 'select', required: true, options: ['Travel', 'Accommodation', 'Meals', 'Equipment', 'Client entertainment', 'Other'] },
        { key: 'amount', label: 'Amount', type: 'number', required: true },
        { key: 'description', label: 'What was it for?', type: 'textarea', required: true },
        { key: 'receipt_reference', label: 'Receipt reference', type: 'text', required: false, placeholder: 'Where the receipt can be found' },
      ],
      steps: [
        { name: 'Manager approval', approverRoles: ids('Manager') },
        { name: 'Finance payment', approverRoles: ids('Admin'), instructions: 'Verify the receipt and schedule reimbursement.' },
      ],
    },
    {
      name: 'Travel Request',
      key: 'TR',
      category: 'Operations',
      description: 'Business travel needing approval before booking.',
      fields: [
        { key: 'destination', label: 'Destination', type: 'text', required: true },
        { key: 'purpose', label: 'Purpose of travel', type: 'textarea', required: true },
        { key: 'depart_date', label: 'Departure date', type: 'date', required: true },
        { key: 'return_date', label: 'Return date', type: 'date', required: true },
        { key: 'estimated_cost', label: 'Estimated total cost', type: 'number', required: true },
      ],
      steps: [
        { name: 'Manager approval', approverRoles: ids('Manager') },
        { name: 'Director sign-off', approverRoles: ids('Director', 'Owner') },
      ],
    },
    {
      name: 'Facilities Request',
      key: 'FR',
      category: 'Operations',
      description: 'Repairs, equipment faults and workspace changes.',
      fields: [
        { key: 'location', label: 'Location', type: 'text', required: true, placeholder: 'e.g. Second floor, meeting room 2' },
        { key: 'issue', label: 'Describe the issue', type: 'textarea', required: true },
        { key: 'priority', label: 'Priority', type: 'select', required: true, options: ['Low', 'Medium', 'High', 'Urgent'] },
      ],
      steps: [{ name: 'Facilities action', approverRoles: ids('Admin'), instructions: 'Schedule the work and confirm completion.' }],
    },
  ];
}


/**
 * Idempotently equips an organisation with its default roles and (optionally) the
 * five starter process templates. Returns the role map by name.
 */
export async function provisionOrganisation(organisation, { seedTemplates = true } = {}) {
  const roleMap = {};
  for (const r of DEFAULT_ROLES) {
    roleMap[r.name] = await Role.findOneAndUpdate(
      { organisation: organisation._id, name: r.name },
      { $set: { ...r, organisation: organisation._id } },
      { upsert: true, returnDocument: 'after' }
    );
  }
  if (seedTemplates) {
    for (const d of defaultTemplates(roleMap)) {
      const exists = await ProcessDefinition.findOne({ organisation: organisation._id, key: d.key });
      if (!exists) {
        await ProcessDefinition.create({ ...d, organisation: organisation._id, initiatorRoles: [], active: true });
      }
    }
  }
  return roleMap;
}

/**
 * Creates an organisation's Super Admin.
 *
 * Takes either a plaintext `password` (the platform console, which invents a
 * temporary one) or a ready `passwordHash` (self-signup, where the applicant
 * chose their own password before the organisation existed and there is nothing to
 * force them to change).
 */
export async function createOrganisationAdmin(
  organisation,
  roleMap,
  { name, email, password, passwordHash, mustChangePassword = true }
) {
  return User.create({
    name,
    email,
    organisation: organisation._id,
    role: roleMap['Super Admin']._id,
    passwordHash: passwordHash ?? (await bcrypt.hash(password, 10)),
    mustChangePassword,
  });
}

/**
 * Turns an organisation name into a free slug: "St. Mary's College" -> st-marys-college,
 * with a numeric suffix if that is taken. Self-signup derives it rather than
 * asking — "slug" is not a word a head employee should have to meet.
 */
export async function uniqueSlug(name) {
  const base =
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'organisation';
  for (let n = 1; n < 100; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await Organisation.findOne({ slug: candidate }))) return candidate;
  }
  // A hundred organisations with one name is not a naming clash, it is a bug or an
  // attack; either way the caller should hear about it rather than guess on.
  throw new Error('Could not derive a unique slug for this organisation name');
}
