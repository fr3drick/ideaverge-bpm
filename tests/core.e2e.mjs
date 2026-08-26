const B = 'http://localhost:4000/api';
const R = []; let bad = false;
const ck = (n, c, x = '') => { R.push((c ? 'PASS' : 'FAIL') + '  ' + n + (c ? '' : '  ' + x)); if (!c) bad = true; };
async function api(t, m, p, b) {
  const r = await fetch(B + p, {
    method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
}
const login = async (e, p = 'Passw0rd!') => (await api(null, 'POST', '/auth/login', { email: e, password: p })).b.token;

const plat = await login('platform@ideaverge.test');
const superadmin = await login('superadmin@northwind.test');
const owner = await login('owner@northwind.test');
const manager = await login('manager@northwind.test');
const employee = await login('employee@northwind.test');
const otherManager = await login('manager@blueharbour.test');

// ---------- multi-tenancy ----------
const defs = (await api(employee, 'GET', '/definitions')).b.definitions;
const leave = defs.find((d) => d.key === 'LR');
let r = await api(employee, 'POST', '/instances', {
  definitionId: leave._id,
  data: { leave_type: 'Annual', start_date: '2026-12-01', end_date: '2026-12-03', reason: 'Break', handover: '' },
});
const id = r.b.instance._id;
ck('request raised in tenant A', r.s === 201, JSON.stringify(r.b).slice(0, 100));

ck('tenant B cannot read tenant A request (404, not 403)',
  (await api(otherManager, 'GET', `/instances/${id}`)).s === 404);
ck('tenant B cannot act on it', (await api(otherManager, 'POST', `/instances/${id}/action`, { action: 'approve' })).s === 404);

r = await api(otherManager, 'GET', '/instances');
ck('tenant B sees none of tenant A traffic',
  r.s === 200 && !(r.b.instances || []).some((i) => String(i._id) === String(id)),
  String((r.b.instances || []).length));

// reference counters are per tenant
const otherDefs = (await api(otherManager, 'GET', '/definitions')).b.definitions;
const otherLeave = otherDefs.find((d) => d.key === 'LR');
r = await api(otherManager, 'POST', '/instances', {
  definitionId: otherLeave._id,
  data: { leave_type: 'Annual', start_date: '2026-12-01', end_date: '2026-12-02', reason: 'Break', handover: '' },
});
ck('both tenants can hold the same reference', r.b.instance.reference === 'LR-0001',
  `tenant B got ${r.b.instance.reference}`);

// ---------- RBAC ----------
ck('super admin has no process access', (await api(superadmin, 'GET', '/instances')).s === 403);
ck('super admin cannot start a request',
  (await api(superadmin, 'POST', '/instances', { definitionId: leave._id, data: {} })).s === 403);
ck('super admin can manage users', (await api(superadmin, 'GET', '/users')).s === 200);
ck('owner cannot manage users', (await api(owner, 'GET', '/users')).s === 403);
ck('employee cannot view all requests', (await api(employee, 'GET', '/instances')).s === 403);
ck('owner can view all requests', (await api(owner, 'GET', '/instances')).s === 200);
ck('employee cannot design processes',
  (await api(employee, 'POST', '/definitions', { name: 'X', key: 'XX' })).s === 403);

// ---------- platform admin holds no tenant role ----------
ck('platform admin cannot read tenant requests', (await api(plat, 'GET', '/instances')).s === 403);
ck('platform admin can list organisations', (await api(plat, 'GET', '/organisations')).s === 200);
ck('a tenant user cannot list organisations', (await api(owner, 'GET', '/organisations')).s === 403);

// ---------- the approval chain still works ----------
r = await api(manager, 'POST', `/instances/${id}/action`, { action: 'approve', comment: 'OK' });
ck('approver can approve', r.s === 200, JSON.stringify(r.b).slice(0, 100));
r = await api(employee, 'GET', `/instances/${id}`);
ck('it advanced rather than completing', r.b.instance.status === 'in_progress' && r.b.instance.currentStep === 1,
  `${r.b.instance.status} step ${r.b.instance.currentStep}`);

const admin = await login('admin@northwind.test');
await api(admin, 'POST', `/instances/${id}/action`, { action: 'approve', comment: 'Done' });
r = await api(employee, 'GET', `/instances/${id}`);
ck('final step completes the request', r.b.instance.status === 'approved', r.b.instance.status);
ck('history records every actor', (r.b.instance.history || []).length >= 3, String((r.b.instance.history||[]).length));

// ---------- starter templates are business processes ----------
ck('five business templates seeded', defs.length === 5, defs.map((d) => d.key).join(','));
ck('no school processes remain', !defs.some((d) => /trip|exam|pupil/i.test(d.name)), defs.map((d) => d.name).join(', '));

console.log(R.join('\n'));
console.log(bad ? '\nSOME CORE CHECKS FAILED' : '\nALL CORE CHECKS PASSED');
process.exit(bad ? 1 : 0);
