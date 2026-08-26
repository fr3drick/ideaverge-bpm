import { Router } from 'express';
import ProcessDefinition from '../models/ProcessDefinition.js';
import ProcessInstance from '../models/ProcessInstance.js';
import { requireAuth, requireOrganisation, permit, hasPerm } from '../middleware/auth.js';
import { buildSnapshot, nextReference, stepApproverRoleIds, validateData } from '../services/workflow.js';
import { notifyRoles, notifyUsers } from '../services/notify.js';
import Organisation from '../models/Organisation.js';
import { buildRequestPdf } from '../services/request-pdf.js';
import { logAudit } from '../services/audit.js';
import { httpError } from '../services/errors.js';

const router = Router();
router.use(requireAuth, requireOrganisation);

/**
 * How long the initiator must wait before chasing the same step again.
 *
 * A reminder button with no cooldown is a harassment tool: it lets one person
 * put twenty identical emails in a colleague's inbox, and it is the fastest
 * way to have the platform's mail marked as spam. Twelve hours lets someone
 * chase a genuinely urgent request twice in a working day and no more.
 */
const NUDGE_COOLDOWN_HOURS = Number(process.env.NUDGE_COOLDOWN_HOURS || 12);

function isApproverNow(user, instance) {
  return (
    instance.status === 'in_progress' &&
    hasPerm(user, 'instances.act') &&
    instance.currentApproverRoles.some((r) => String(r) === String(user.role._id)) &&
    String(instance.initiator) !== String(user._id)
  );
}

function assertCanView(user, instance) {
  if (String(instance.initiator) === String(user._id)) return;
  if (hasPerm(user, 'instances.view_all')) return;
  if (hasPerm(user, 'instances.act')) {
    const everApprover = (instance.definitionSnapshot.steps || []).some((s) =>
      (s.approverRoles || []).some((r) => String(r.id) === String(user.role._id))
    );
    if (everApprover) return;
  }
  throw httpError(403, 'You do not have access to this request');
}

function viewerContext(user, instance) {
  const isInitiator = String(instance.initiator) === String(user._id);
  const lastForStep = [...(instance.nudges || [])]
    .filter((n) => n.step === instance.currentStep)
    .sort((a, b) => new Date(b.at) - new Date(a.at))[0];

  return {
    canAct: isApproverNow(user, instance),
    canResubmit: instance.status === 'returned' && isInitiator,
    isInitiator,
    // Whether the reminder button should be offered at all, and when it comes
    // back — the client shows the wait rather than letting someone press a
    // button that is only going to be refused.
    canNudge:
      isInitiator &&
      instance.status === 'in_progress' &&
      (instance.currentApproverRoles?.length ?? 0) > 0 &&
      (!lastForStep || (Date.now() - new Date(lastForStep.at)) / 3_600_000 >= NUDGE_COOLDOWN_HOURS),
    lastNudgedAt: lastForStep?.at ?? null,
    nudgeCooldownHours: NUDGE_COOLDOWN_HOURS,
  };
}

router.post('/', permit('instances.initiate'), async (req, res) => {
  const { definitionId, data } = req.body || {};
  const def = await ProcessDefinition.findOne({ _id: definitionId, organisation: req.user.organisation._id });
  if (!def || !def.active) throw httpError(400, 'Process not found or inactive');
  const allowed =
    def.initiatorRoles.length === 0 ||
    def.initiatorRoles.some((r) => String(r) === String(req.user.role._id));
  if (!allowed) throw httpError(403, 'Your role cannot start this process');

  const snapshot = await buildSnapshot(def);
  const clean = validateData(snapshot.fields, data);
  const reference = await nextReference(req.user.organisation._id, def.key);
  const instance = await ProcessInstance.create({
    organisation: req.user.organisation._id,
    reference,
    definition: def._id,
    definitionSnapshot: snapshot,
    initiator: req.user._id,
    initiatorName: req.user.name,
    data: clean,
    currentStep: 0,
    currentApproverRoles: stepApproverRoleIds(snapshot, 0),
    status: 'in_progress',
    history: [
      {
        action: 'submitted',
        by: req.user._id,
        byName: req.user.name,
        roleName: req.user.role.name,
        stepIndex: 0,
        stepName: snapshot.steps[0].name,
      },
    ],
  });
  await notifyRoles(
    instance.currentApproverRoles,
    `${reference} · ${snapshot.name}: new request from ${req.user.name} awaits "${snapshot.steps[0].name}"`,
    instance,
    req.user._id,
    { event: 'submitted' }
  );
  logAudit(req.user, 'instances.create', 'instance', instance._id, { reference });
  res.status(201).json({ instance });
});

router.get('/mine', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const instances = await ProcessInstance.find({
    organisation: req.user.organisation._id,
    initiator: req.user._id,
  })
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit);
  res.json({ instances });
});

// The caller's approval queue: in-progress requests whose current step is
// assigned to their role (own requests excluded — no self-approval).
router.get('/tasks', permit('instances.act'), async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const instances = await ProcessInstance.find({
    organisation: req.user.organisation._id,
    status: 'in_progress',
    currentApproverRoles: req.user.role._id,
    initiator: { $ne: req.user._id },
  })
    .sort({ updatedAt: 1 })
    .skip(skip)
    .limit(limit);
  res.json({ instances });
});

const ALLOWED_STATUSES = ['in_progress', 'approved', 'rejected', 'returned'];

router.get('/', permit('instances.view_all'), async (req, res) => {
  const filter = { organisation: req.user.organisation._id };
  if (req.query.status) {
    const statusStr = String(req.query.status);
    if (!ALLOWED_STATUSES.includes(statusStr)) throw httpError(400, 'Invalid status filter');
    filter.status = statusStr;
  }
  const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const instances = await ProcessInstance.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit);
  res.json({ instances });
});

router.get('/:id', async (req, res) => {
  const instance = await ProcessInstance.findOne({ _id: req.params.id, organisation: req.user.organisation._id });
  if (!instance) throw httpError(404, 'Request not found');
  assertCanView(req.user, instance);
  res.json({ instance, viewer: viewerContext(req.user, instance) });
});

/**
 * Reminds whoever the request is currently sitting with that it is waiting.
 *
 * Only the person who raised it may send this. Anyone who can view all
 * requests could otherwise chase steps that are none of their business, and
 * the point of the feature is to unblock your own request rather than to
 * police other people's queues.
 *
 * Recipients are resolved from the roles that can act on the current step,
 * which is the same rule the approval queue uses — so a nudge always reaches
 * exactly the people who could clear it.
 */
router.post('/:id/nudge', permit('instances.initiate'), async (req, res) => {
  const instance = await ProcessInstance.findOne({ _id: req.params.id, organisation: req.user.organisation._id });
  if (!instance) throw httpError(404, 'Request not found');

  if (String(instance.initiator) !== String(req.user._id)) {
    throw httpError(403, 'Only the person who raised this request can send a reminder.');
  }
  if (instance.status !== 'in_progress') {
    throw httpError(400, `This request is ${instance.status.replace('_', ' ')} — there is nobody waiting to approve it.`);
  }
  if (!instance.currentApproverRoles?.length) {
    throw httpError(400, 'This request has no approver assigned to its current step.');
  }

  // Cooldown is per step: moving forward means a different person, who has
  // not been chased yet.
  const lastForStep = [...instance.nudges]
    .filter((n) => n.step === instance.currentStep)
    .sort((a, b) => new Date(b.at) - new Date(a.at))[0];
  if (lastForStep) {
    const hoursSince = (Date.now() - new Date(lastForStep.at)) / 3_600_000;
    if (hoursSince < NUDGE_COOLDOWN_HOURS) {
      const wait = Math.ceil(NUDGE_COOLDOWN_HOURS - hoursSince);
      throw httpError(429, `You reminded them recently. You can send another reminder in ${wait} hour${wait === 1 ? '' : 's'}.`);
    }
  }

  const note = String(req.body?.note || '').trim().slice(0, 300);
  const submittedAt = instance.history?.[0]?.at || instance.createdAt;
  const waitingDays = Math.max(0, Math.floor((Date.now() - new Date(submittedAt)) / 86_400_000));

  // Recorded before the send: the outbox dedupe key is built from the number
  // of nudges, so the row has to exist first or two rapid calls would collide
  // on the same key and the second would vanish as a duplicate.
  instance.nudges.push({
    at: new Date(),
    by: req.user._id,
    byName: req.user.name,
    step: instance.currentStep,
    note,
    recipients: 0,
  });
  await instance.save();
  const occurrence = instance.nudges.length;

  const message = `${req.user.name} sent a reminder about ${instance.reference}`;
  const sent = await notifyRoles(
    instance.currentApproverRoles,
    message,
    instance,
    req.user._id,
    { event: 'nudge', key: `nudge:${instance._id}:${occurrence}`, note, fromName: req.user.name, waitingDays }
  );

  const recipients = sent ?? 0;
  instance.nudges[instance.nudges.length - 1].recipients = recipients;
  await instance.save();

  logAudit(req.user, 'instances.nudge', 'instance', instance._id, {
    reference: instance.reference, step: instance.currentStep, recipients,
  });
  res.json({ ok: true, recipients, instance });
});

/**
 * Downloads the request as a PDF record.
 *
 * Restricted to fully approved requests: the document is a record of a
 * completed approval, and an in-flight one would misrepresent itself on
 * paper once printed and filed. Generated on demand rather than stored,
 * since it is entirely derivable from the instance.
 */
router.get('/:id/pdf', async (req, res) => {
  const instance = await ProcessInstance.findOne({ _id: req.params.id, organisation: req.user.organisation._id });
  if (!instance) throw httpError(404, 'Request not found');
  assertCanView(req.user, instance);
  if (instance.status !== 'approved') {
    throw httpError(400, 'Only fully approved requests can be downloaded as PDF');
  }

  const organisation = await Organisation.findById(instance.organisation).select('name');
  const filename = `${instance.reference || 'request'}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  // Quoted and stripped of anything that could break the header.
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/["\\\r\n]/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  logAudit(req.user, 'instances.export_pdf', 'instance', instance._id, { reference: instance.reference });
  buildRequestPdf(instance, organisation?.name || '', req.user).pipe(res);
});

router.post('/:id/action', permit('instances.act'), async (req, res) => {
  const { action, comment = '' } = req.body || {};
  if (!['approve', 'reject', 'return'].includes(action)) throw httpError(400, 'Invalid action');
  if ((action === 'reject' || action === 'return') && !String(comment).trim()) {
    throw httpError(400, 'A comment is required when rejecting or returning a request');
  }
  const instance = await ProcessInstance.findOne({ _id: req.params.id, organisation: req.user.organisation._id });
  if (!instance) throw httpError(404, 'Request not found');
  if (!isApproverNow(req.user, instance)) {
    throw httpError(403, 'This request is not awaiting your action');
  }

  const snapshot = instance.definitionSnapshot;
  const stepIndex = instance.currentStep;
  const stepName = snapshot.steps[stepIndex]?.name || `Step ${stepIndex + 1}`;
  const entry = {
    by: req.user._id,
    byName: req.user.name,
    roleName: req.user.role.name,
    stepIndex,
    stepName,
    comment: String(comment).trim(),
    action: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'returned',
  };

  let update = {};
  let notifyNextRoles = false;
  let nextApproverRoles = [];
  let nextStepName = '';

  if (action === 'approve') {
    if (stepIndex + 1 < snapshot.steps.length) {
      const nextStepIndex = stepIndex + 1;
      nextApproverRoles = stepApproverRoleIds(snapshot, nextStepIndex);
      nextStepName = snapshot.steps[nextStepIndex]?.name || `Step ${nextStepIndex + 1}`;
      notifyNextRoles = true;
      update = {
        $set: {
          currentStep: nextStepIndex,
          currentApproverRoles: nextApproverRoles,
        },
        $push: { history: entry },
      };
    } else {
      update = {
        $set: {
          status: 'approved',
          currentApproverRoles: [],
        },
        $push: { history: entry },
      };
    }
  } else if (action === 'reject') {
    update = {
      $set: {
        status: 'rejected',
        currentApproverRoles: [],
      },
      $push: { history: entry },
    };
  } else {
    update = {
      $set: {
        status: 'returned',
        currentApproverRoles: [],
      },
      $push: { history: entry },
    };
  }

  // Atomic conditional update prevents concurrency race conditions (TOCTOU)
  const updatedInstance = await ProcessInstance.findOneAndUpdate(
    {
      _id: instance._id,
      organisation: req.user.organisation._id,
      currentStep: stepIndex,
      status: 'in_progress',
    },
    update,
    { returnDocument: 'after' }
  );

  if (!updatedInstance) {
    throw httpError(409, 'This request state was modified by another approver. Please reload.');
  }

  if (action === 'approve') {
    if (notifyNextRoles) {
      await notifyRoles(
        nextApproverRoles,
        `${updatedInstance.reference} · ${snapshot.name}: awaiting "${nextStepName}"`,
        updatedInstance,
        updatedInstance.initiator,
        { event: 'awaiting' }
      );
      await notifyUsers(
        [updatedInstance.initiator],
        `${updatedInstance.reference}: "${stepName}" approved by ${req.user.name}`,
        updatedInstance,
        { event: 'step_approved' }
      );
    } else {
      await notifyUsers(
        [updatedInstance.initiator],
        `${updatedInstance.reference} · ${snapshot.name}: fully approved`,
        updatedInstance,
        { event: 'approved' }
      );
    }
  } else if (action === 'reject') {
    await notifyUsers(
      [updatedInstance.initiator],
      `${updatedInstance.reference} · ${snapshot.name}: rejected at "${stepName}"`,
      updatedInstance,
      { event: 'rejected' }
    );
  } else {
    await notifyUsers(
      [updatedInstance.initiator],
      `${updatedInstance.reference} · ${snapshot.name}: returned for changes — see comment`,
      updatedInstance,
      { event: 'returned' }
    );
  }

  logAudit(req.user, `instances.${action}`, 'instance', updatedInstance._id, {
    reference: updatedInstance.reference,
    step: stepName,
  });
  res.json({ instance: updatedInstance, viewer: viewerContext(req.user, updatedInstance) });
});

// Initiator fixes the data of a returned request; the approval chain restarts
// from step 1 so every approver reviews the updated version.
router.post('/:id/resubmit', permit('instances.initiate'), async (req, res) => {
  const instance = await ProcessInstance.findOne({ _id: req.params.id, organisation: req.user.organisation._id });
  if (!instance) throw httpError(404, 'Request not found');
  if (String(instance.initiator) !== String(req.user._id)) {
    throw httpError(403, 'Only the initiator can resubmit this request');
  }
  if (instance.status !== 'returned') throw httpError(400, 'Only returned requests can be resubmitted');

  // Verify process definition is still active and initiator's current role is permitted
  const def = await ProcessDefinition.findOne({ _id: instance.definition, organisation: req.user.organisation._id });
  if (!def || !def.active) throw httpError(400, 'This process is no longer active and cannot be resubmitted');
  const allowed =
    def.initiatorRoles.length === 0 ||
    def.initiatorRoles.some((r) => String(r) === String(req.user.role._id));
  if (!allowed) throw httpError(403, 'Your current role is not authorized to initiate this process');

  const snapshot = instance.definitionSnapshot;
  const cleanData = validateData(snapshot.fields, req.body?.data);
  const entry = {
    action: 'resubmitted',
    by: req.user._id,
    byName: req.user.name,
    roleName: req.user.role?.name,
    stepIndex: 0,
    stepName: snapshot.steps[0]?.name || 'Step 1',
    comment: String(req.body?.comment || '').trim(),
  };

  const initialApproverRoles = stepApproverRoleIds(snapshot, 0);

  const updatedInstance = await ProcessInstance.findOneAndUpdate(
    {
      _id: instance._id,
      organisation: req.user.organisation._id,
      initiator: req.user._id,
      status: 'returned',
    },
    {
      $set: {
        data: cleanData,
        status: 'in_progress',
        currentStep: 0,
        currentApproverRoles: initialApproverRoles,
      },
      $push: { history: entry },
    },
    { returnDocument: 'after' }
  );

  if (!updatedInstance) {
    throw httpError(409, 'Request state has changed; please refresh.');
  }

  await notifyRoles(
    updatedInstance.currentApproverRoles,
    `${updatedInstance.reference} · ${snapshot.name}: resubmitted by ${req.user.name}, awaiting "${snapshot.steps[0]?.name || 'Step 1'}"`,
    updatedInstance,
    req.user._id,
    { event: 'resubmitted' }
  );
  logAudit(req.user, 'instances.resubmit', 'instance', updatedInstance._id, { reference: updatedInstance.reference });
  res.json({ instance: updatedInstance, viewer: viewerContext(req.user, updatedInstance) });
});

export default router;
