import AuditLog from '../models/AuditLog.js';

// Fire-and-forget: an audit failure must never break the request.
// The organisation is taken from the actor unless explicitly overridden
// (platform admins acting on an organisation pass that organisation's id).
export function logAudit(user, action, entityType, entityId, details = {}, organisation) {
  AuditLog.create({
    organisation: organisation ?? user?.organisation?._id ?? user?.organisation ?? null,
    actor: user?._id,
    actorName: user?.name,
    action,
    entityType,
    entityId: entityId ? String(entityId) : undefined,
    details,
  }).catch(() => {});
}
