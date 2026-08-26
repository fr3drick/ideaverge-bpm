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

const employee = await login('employee@northwind.test');
const manager = await login('manager@northwind.test');
const admin = await login('admin@northwind.test');
const owner = await login('owner@northwind.test');
const other = await login('manager@blueharbour.test');

// Raise a leave request as the employee.
const defs = (await api(employee, 'GET', '/definitions')).b.definitions;
const leave = defs.find((d) => d.key === 'LR');
let r = await api(employee, 'POST', '/instances', {
  definitionId: leave._id,
  data: { leave_type: 'Annual', start_date: '2026-09-01', end_date: '2026-09-05', reason: 'Family visit', handover: 'Covered by Ada' },
});
ck('request raised', r.s === 201, JSON.stringify(r.b).slice(0, 140));
const id = r.b.instance._id;
const ref = r.b.instance.reference;

// ---------- who may nudge ----------
r = await api(manager, 'POST', `/instances/${id}/nudge`, {});
ck('an approver cannot nudge their own queue', r.s === 403, `${r.s} ${r.b.error}`);
r = await api(owner, 'POST', `/instances/${id}/nudge`, {});
ck('view-all users cannot nudge someone else\'s request', r.s === 403, `${r.s} ${r.b.error}`);
ck('another tenant gets 404, not 403', (await api(other, 'POST', `/instances/${id}/nudge`, {})).s === 404);

// ---------- the nudge itself ----------
r = await api(employee, 'POST', `/instances/${id}/nudge`, { note: 'Flights get more expensive next week.' });
ck('initiator can nudge', r.s === 200, `${r.s} ${JSON.stringify(r.b).slice(0, 120)}`);
ck('it reports who was reached', r.b.recipients >= 1, `recipients=${r.b.recipients}`);
ck('it is recorded on the instance', r.b.instance.nudges?.length === 1, JSON.stringify(r.b.instance.nudges));
ck('the note is kept', r.b.instance.nudges[0].note === 'Flights get more expensive next week.');
ck('the step is recorded', r.b.instance.nudges[0].step === 0, String(r.b.instance.nudges[0].step));

// in-app notification reached the approver
const notes = (await api(manager, 'GET', '/notifications')).b.notifications;
ck('approver gets an in-app notification', notes.some((n) => n.message.includes('reminder') && n.reference === ref),
  notes.slice(0, 2).map((n) => n.message).join(' | '));

// ---------- cooldown ----------
r = await api(employee, 'POST', `/instances/${id}/nudge`, {});
ck('a second nudge is throttled', r.s === 429, `${r.s} ${r.b.error}`);
ck('the throttle says when they can retry', /hour/i.test(r.b.error || ''), r.b.error);

// ---------- cooldown is per step, not per request ----------
await api(manager, 'POST', `/instances/${id}/action`, { action: 'approve', comment: 'Fine' });
r = await api(employee, 'GET', `/instances/${id}`);
ck('request advanced to the next step', r.b.instance.currentStep === 1, String(r.b.instance.currentStep));
r = await api(employee, 'POST', `/instances/${id}/nudge`, {});
ck('the new approver can be nudged immediately', r.s === 200, `${r.s} ${r.b.error}`);
ck('the new nudge is on the new step', r.b.instance.nudges.at(-1).step === 1, JSON.stringify(r.b.instance.nudges.at(-1)));

// ---------- nothing to nudge once it is finished ----------
await api(admin, 'POST', `/instances/${id}/action`, { action: 'approve', comment: 'Approved' });
r = await api(employee, 'GET', `/instances/${id}`);
ck('request is fully approved', r.b.instance.status === 'approved', r.b.instance.status);
r = await api(employee, 'POST', `/instances/${id}/nudge`, {});
ck('an approved request cannot be nudged', r.s === 400 && /nobody/i.test(r.b.error || ''), `${r.s} ${r.b.error}`);

// ---------- the PDF, which is the other headline requirement ----------
const pdf = await fetch(`${B}/instances/${id}/pdf`, { headers: { Authorization: 'Bearer ' + employee } });
const buf = Buffer.from(await pdf.arrayBuffer());
ck('approved request downloads as PDF', pdf.status === 200 && buf.subarray(0, 4).toString() === '%PDF', String(pdf.status));
ck('the PDF is a single page', (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length === 1,
  String((buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length));

// an in-flight request must not produce a "record" PDF
r = await api(employee, 'POST', '/instances', {
  definitionId: leave._id,
  data: { leave_type: 'Sick', start_date: '2026-10-01', end_date: '2026-10-02', reason: 'Flu', handover: '' },
});
const openId = r.b.instance._id;
const openPdf = await fetch(`${B}/instances/${openId}/pdf`, { headers: { Authorization: 'Bearer ' + employee } });
ck('an unapproved request has no PDF', openPdf.status === 400, String(openPdf.status));

console.log(R.join('\n'));
console.log(bad ? '\nSOME NUDGE CHECKS FAILED' : '\nALL NUDGE CHECKS PASSED');
process.exit(bad ? 1 : 0);
