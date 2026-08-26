# IdeaVerge BPM — Product Requirements Document

| | |
|---|---|
| **Product** | IdeaVerge BPM — multi-tenant business process management platform for businesses |
| **Document version** | 1.2 |
| **Status** | Approved — in active development |
| **Date** | 23 August 2026 |
| **Platform** | Web application (desktop-first, responsive) |
| **Technology** | Angular 20 · Node.js/Express · MongoDB |

## 1. Executive summary

Businesses run dozens of recurring administrative processes — leave requests, purchase
requisitions, field-trip approvals, exam-paper moderation — usually over paper forms, chat
messages, and email threads. Approvals stall, records get lost, and leadership has no
visibility into what is pending where.

IdeaVerge BPM is a web platform on which an organisation defines its own processes and runs them
digitally. A process is a form plus an ordered approval chain: staff submit requests, the
right roles approve at each step, and every action is time-stamped in an auditable trail.
Roles, permissions, and the processes themselves are configured entirely from the admin UI —
the organisation never needs a developer to add a new workflow.

Version 1.0 (shipped) delivers the complete core loop: configurable role-based access
control, a process designer, the workflow engine with approve / reject / return-and-resubmit,
work queues, in-app notifications, dashboards, and an audit log — seeded with six roles and
five ready-made organisation processes.

## 2. Problem statement

- Requests travel by paper, WhatsApp, and email: there is no single source of truth, no
  status tracking, and no reliable record of who approved what.
- Approvals depend on physically finding the right person; a single absence stalls a request
  indefinitely.
- Governance-sensitive decisions (fee waivers, purchases, disciplinary steps) lack an audit
  trail.
- Every organisation's hierarchy differs (owner vs. director vs. line manager), so rigid
  off-the-shelf tools fit poorly, and custom software per process is unaffordable.

## 3. Goals & success metrics

| Goal | Success metric |
|---|---|
| Digitise recurring approval processes | ≥ 80% of target processes run on-platform within one term |
| Speed up decisions | Median request cycle time reduced ≥ 50% vs. paper baseline |
| Full accountability | 100% of decisions carry actor, role, timestamp, and mandatory comment on reject/return |
| Self-service configurability | A new process goes live in under 15 minutes with no developer involvement |
| Adoption | ≥ 90% of teaching and administrative staff active in the first month |

## 4. Non-goals (v1)

- Student- or parent-facing portals — the platform is for staff.
- File attachments on requests (roadmap v1.1).
- Email/SMS/push delivery of notifications — in-app only in v1 (email in v1.1).
- Parallel or conditional approval branches; SLA timers and escalation (roadmap v1.2).
- Reporting, exports, and analytics beyond dashboard counts (roadmap v2.0).
- SSO and self-service password reset by email (roadmap v2.0).
- Payroll, accounting, timetabling, or LMS features — this is a BPM product only.

## 5. Users & personas

| Persona | Description | Primary needs |
|---|---|---|
| Employee | Teaching staff; the most frequent initiator | Quick forms, visible status, easy resubmission when returned |
| Organisation Admin | Operational hub of the organisation office | A triage queue, first-line review, maintaining process definitions |
| Manager | Academic head | Approve academic/HR matters, organisation-wide visibility, audit |
| Director | Financial authority | Budget sign-offs, oversight, audit |
| Owner | Ultimate oversight | Everything a director sees plus process design |
| Super Admin | IT/platform administrator | Manage accounts and access — provably without reach into organisation operations |

## 6. Key user stories

- **US-1** As a employee, I can pick a process, fill in its form, and submit it, receiving a reference number.
- **US-2** As a employee, I can watch my request advance step by step and read approver comments.
- **US-3** As a employee, when my request is returned, I can edit the data and resubmit; the chain restarts from step 1.
- **US-4** As an approver, I have a queue containing exactly the requests waiting for my role.
- **US-5** As an approver, I can approve, reject (mandatory comment), or return (mandatory comment) a request.
- **US-6** As an approver, I can see the full form data, chain position, and history before deciding.
- **US-7** As a manager/director/owner, I can see all requests in the organisation and filter by status.
- **US-8** As a user with design rights, I can create a new process (fields + steps) and activate/deactivate it.
- **US-9** As a super admin, I can create users, assign roles, reset passwords, and deactivate accounts.
- **US-10** As a super admin, I can create roles and set their permissions from a checkbox matrix.
- **US-11** As any user, I receive in-app notifications when action is needed or a decision lands.
- **US-12** As leadership, I can review a chronological audit log of administrative actions.
- **US-13** As a requester, once my request is fully approved, I can download it as a PDF to file or forward as proof of approval.
- **US-14** As a requester or approver, I can print an approved request straight from the browser without it looking like a web page.
- **US-15** As any user, I can copy a link to a request at any stage so I can point a colleague at it in chat or email.
- **US-16** As an organisation owner or administrator, I can register my organisation myself from the sign-in page, without having to reach the platform team first.
- **US-17** As someone registering, I prove my email address with a code before I am asked anything about my organisation, so a stranger cannot register an organisation in my name.
- **US-18** As the Super Admin of an organisation that is still pending, signing in tells me my organisation is not approved yet and what happens next — not a broken application.
- **US-19** As a platform administrator, I see every organisation waiting for review with the details it gave, and can approve it or reject it with a reason.
- **US-20** As a newly approved Super Admin, I am told by email that my organisation is live and that I can start inviting staff.

## 7. Functional requirements

FR-1 to FR-36 shipped in **v1.0**. FR-37 to FR-40 are the **v1.1** additions covered by
§7.10, and FR-41 to FR-50 the **v1.2** self-onboarding scope in §7.11; the wider release
plan is in §11.

### 7.1 Authentication & accounts

| ID | Requirement | Priority |
|---|---|---|
| FR-1 | Email + password sign-in issuing a JWT session token (24-hour expiry) | P0 |
| FR-2 | Passwords stored as bcrypt hashes; minimum length 8 characters | P0 |
| FR-3 | Users created with a temporary password must change it at first sign-in before using the app | P1 |
| FR-4 | Users can change their own password (current password required) | P1 |
| FR-5 | Deactivated accounts can neither sign in nor keep using existing tokens | P0 |

### 7.2 Roles & permissions (configurable RBAC)

| ID | Requirement | Priority |
|---|---|---|
| FR-6 | Roles are data — name, description, permission set — created and edited in the UI | P0 |
| FR-7 | Permission catalogue: `users.manage`, `roles.manage`, `definitions.manage`, `instances.initiate`, `instances.act`, `instances.view_all`, `audit.view` | P0 |
| FR-8 | Every API endpoint enforces permissions server-side; navigation and screens are filtered by the same permissions | P0 |
| FR-9 | The Super Admin role is system-locked: not editable, not deletable, and holds only `users.manage` + `roles.manage` — structurally excluded from every process feature | P0 |
| FR-10 | A role cannot be deleted while users hold it or a process references it | P0 |
| FR-11 | Default roles seeded: Super Admin, Owner, Director, Manager, Admin, Employee — all but Super Admin fully editable | P0 |

### 7.3 User management

| ID | Requirement | Priority |
|---|---|---|
| FR-12 | `users.manage` grants: create user (name, email, role, temporary password), edit, change role, deactivate/reactivate, reset password | P0 |
| FR-13 | Users cannot deactivate their own account | P1 |
| FR-14 | Accounts are deactivated, never deleted — history referencing a user stays intact | P0 |

### 7.4 Process designer

| ID | Requirement | Priority |
|---|---|---|
| FR-15 | A process definition = name, unique 2–5-letter key (reference prefix), category, description, optional initiator-role restriction, ordered form fields, ordered approval steps | P0 |
| FR-16 | Field types: text, long text, number, date, dropdown (with options), checkbox; per-field required flag and placeholder | P0 |
| FR-17 | Each step names at least one approver role; a process has at least one step | P0 |
| FR-18 | Processes can be deactivated (hidden from the catalogue; existing requests unaffected) and deleted only while no requests exist | P0 |
| FR-19 | Server-side validation: unique name and key, valid field configurations, referenced roles must exist, dropdowns need options | P0 |

### 7.5 Workflow engine

| ID | Requirement | Priority |
|---|---|---|
| FR-20 | Initiating requires `instances.initiate` and membership of the process's initiator roles (when restricted); submitted data is validated against the field schema server-side | P0 |
| FR-21 | Every request receives a sequential reference (`LR-0001`) from an atomic per-process counter | P0 |
| FR-22 | Each request stores a frozen snapshot of its definition (fields, steps, role names); later edits to the process never alter existing requests | P0 |
| FR-23 | States: In progress → Approved / Rejected / Returned; approval on the final step completes the request | P0 |
| FR-24 | Reject and Return require a comment; Approve comments are optional | P0 |
| FR-25 | Only users whose role is on the current step and who hold `instances.act` may act; initiators can never act on their own request | P0 |
| FR-26 | Returned requests are editable by the initiator only; resubmission restarts the chain at step 1 with history preserved | P0 |
| FR-27 | Every action appends an immutable history entry: actor, role, step, action, comment, timestamp | P0 |

### 7.6 Queues & visibility

| ID | Requirement | Priority |
|---|---|---|
| FR-28 | "My requests": everything I initiated, with live status | P0 |
| FR-29 | "Approvals": requests whose current step targets my role, excluding my own | P0 |
| FR-30 | "All requests" for `instances.view_all` holders, filterable by status | P0 |
| FR-31 | Request detail shows form data, the approval chain with progress states, and the full timeline; action buttons appear only for the legitimate current approver | P0 |
| FR-32 | Detail access is limited to the initiator, `view_all` holders, and the process's step approvers | P0 |

### 7.7 Notifications

| ID | Requirement | Priority |
|---|---|---|
| FR-33 | In-app notifications: approvers notified when a request reaches their step; initiators notified of every decision | P0 |
| FR-34 | Notification bell with unread badge, list, mark-all-read, and click-through to the request | P1 |

### 7.8 Dashboard

| ID | Requirement | Priority |
|---|---|---|
| FR-35 | Personal counters (awaiting my action, my open requests); organisation-wide totals by status for `view_all` holders; recent activity | P1 |

### 7.9 Audit log

| ID | Requirement | Priority |
|---|---|---|
| FR-36 | Administrative and workflow actions (sign-ins, user/role/process changes, decisions) recorded and viewable latest-first by `audit.view` holders | P1 |

### 7.10 Request records & sharing

| ID | Requirement | Priority |
|---|---|---|
| FR-37 | A fully approved request can be downloaded as a PDF record containing the organisation name, reference, process, requester, submission and completion dates, every submitted field, and each approval step with approver, role, decision, comment and timestamp | P1 |
| FR-38 | The PDF is generated on demand from the request's definition snapshot — never stored — so it always matches the record and renders historic requests with the labels and chain they were approved under. Each page carries a footer naming the exporter and generation time | P1 |
| FR-39 | Download and print are offered **only** when a request is fully approved; both are refused server-side for any other status. Print produces the same PDF document as the download rather than a separately styled page | P1 |
| FR-40 | A copy-link control is available on a request at **every** status, placing an absolute URL to that request on the clipboard. The link grants no access of its own — recipients still need permission to open it | P1 |

Export reuses the same authorisation as viewing a request (initiator, `instances.view_all`
holders, and the process's step approvers) and is written to the audit log, since an export
leaves the system and governance reviewers care who took a copy.

### 7.11 Organisation self-onboarding

Until now every organisation arrived by the platform team creating it in the console. FR-41 to
FR-50 add a public route in: an organisation's owner or administrator registers, proves their
address, describes the organisation, and waits for a decision.

| ID | Requirement | Priority |
|---|---|---|
| FR-41 | A public registration flow, linked from the sign-in page and labelled throughout as being for **organisation owners and administrators**, collects the applicant's full name, work email, and a password they choose themselves | P0 |
| FR-42 | The address is proved by a six-digit numeric code emailed to it. The code **expires 60 minutes** after issue, allows at most 6 attempts before it is burned, is stored only as a hash, and can be replaced on request | P0 |
| FR-43 | Only a verified applicant may describe their organisation: name, contact email, phone, street address, town/city and country are required; state/region, website and staff count are optional. The URL slug is derived from the name and de-duplicated — an administrator is never asked for one | P0 |
| FR-44 | Submission creates the organisation with status `pending`, its six default roles, and the Super Admin account holding the password chosen at registration — no temporary credential is issued, so there is nothing to force a change of at first sign-in | P0 |
| FR-45 | Starter process templates are laid down at approval, not at registration, so an organisation that is never approved leaves behind only the record of having asked | P1 |
| FR-46 | The Super Admin of a pending organisation **can sign in and is shown that the organisation is awaiting approval**, with what has been done and what happens next. Every organisation-scoped API endpoint refuses until approval, so no user can be invited and no process started ahead of the decision | P0 |
| FR-47 | Pending registrations appear in the platform console as a review queue, each row carrying the organisation's submitted details and the account that registered it — approving an organisation is a judgement about whether the person asking speaks for it | P0 |
| FR-48 | Approval activates the organisation, seeds the starter templates, and emails its Super Admin that the organisation is live and that they can begin inviting staff from *Administration → Users* | P0 |
| FR-49 | Rejection requires a reason, which is emailed to the applicant and shown when they sign in. The account and the organisation row survive, so a decision can be reversed without registering again | P1 |
| FR-50 | Registration endpoints are rate-limited per email address and per IP. Abandoned registrations are swept after seven days; converted ones are kept as the record of how that organisation arrived | P1 |

**Review state is not suspension.** An organisation carries a `status` of `pending`, `approved` or
`rejected` alongside the existing `active` flag. `status` is the decision on whether the
tenant should exist; `active` is the platform suspending one it already approved. Organisations
created in the console are `approved` from birth, which is also the default, so every organisation
that predates this feature keeps working untouched.

**On address enumeration.** Unlike `POST /auth/forgot-password`, registration says plainly
when an address already has an account. A signup form that answers "check your email" for an
address that will never receive a code traps the honest majority — someone who forgot they
already have an account — and the code step that follows makes the pretence impossible to
sustain. The rate limits in FR-50 are what stop the endpoint becoming a bulk address oracle.

### 7.12 Reminders

| ID | Requirement | Priority |
|---|---|---|
| FR-51 | The person who raised a request can send a reminder to whoever it is currently awaiting, delivered as both an email and an in-app notification, with an optional note of up to 300 characters | P1 |
| FR-52 | Only the initiator may send it, and only while the request is in progress and has an approver assigned. Someone who can view all requests cannot chase steps that are not theirs | P0 |
| FR-53 | Recipients are resolved from the roles that can act on the current step — the same rule the approval queue uses — so a reminder always reaches exactly the people who could clear it | P0 |
| FR-54 | One reminder per approval step per `NUDGE_COOLDOWN_HOURS` (default 12). The cooldown is tracked **per step**, so when a request moves on, the next approver can be reminded immediately rather than inheriting a cooldown they had nothing to do with | P0 |
| FR-55 | Reminders are recorded on the request — who sent it, when, which step, how many people it reached — so the UI can show when it was last chased and the history is auditable | P1 |

**On throttling.** A reminder button with no cooldown is a harassment tool: it
lets one person put twenty identical emails into a colleague's inbox, and it is
the fastest route to having the platform's mail marked as spam. Twelve hours
lets someone chase a genuinely urgent request twice in a working day and no
more. The UI does not offer the button while the cooldown is running, rather
than offering one that will be refused.

## 8. Non-functional requirements

- **Security** — bcrypt (cost 10) password hashing; HS256-signed JWTs with 24-hour expiry;
  permissions enforced by middleware on every route; the client is never trusted for
  authorisation; role changes take effect on the next request. Signup codes and reset tokens
  are stored as SHA-256 hashes and never in the clear; the public registration endpoints are
  rate-limited per address and per IP, and a verification code is burned after six wrong
  guesses.
- **Data integrity** — definition snapshots on every request; atomic reference counters;
  deletion blocked for referenced roles/processes; deactivation instead of user deletion.
- **Usability** — any process startable in ≤ 3 clicks from the dashboard; dynamic forms with
  inline validation; responsive layout usable from ~360 px wide.
- **Performance** — p95 API response < 300 ms at expected organisation scale (≈ 200 staff,
  thousands of requests per term); approval queues served by indexed queries.
- **Compatibility** — evergreen desktop and mobile browsers (Chrome, Edge, Firefox, Safari).
- **Operations** — stateless API (horizontally scalable); MongoDB standalone or Atlas;
  idempotent seed script with a `--fresh` reset for staging environments.

## 9. System architecture

| Component | Technology | Responsibilities |
|---|---|---|
| Frontend SPA | Angular 20 + Angular Material | Permission-aware routing and menus, JWT interceptor, dynamic form renderer, admin consoles |
| REST API | Node.js + Express | Authentication, RBAC middleware, workflow engine, validation, notifications, audit |
| Database | MongoDB (Mongoose) | Documents for users, roles, definitions, requests, notifications, audit, counters |

**Collections:** `organisations` (name, slug, contact details, review `status`, `active`),
`organisationsignups` (a registration in progress: hashed password, hashed verification code and
its expiry, hashed step token), `users`, `roles`, `processdefinitions`, `processinstances`
(definition snapshot, form data, current step, current approver roles, history),
`notifications`, `emailoutboxes`, `passwordresets`, `auditlogs`, `counters`.

**API surface:** `/api/auth`, `/api/signup` (+ `/verify`, `/resend`, `/organisation` — the only
unauthenticated write path besides sign-in and password reset), `/api/organisations` (+ `/:id/approve`,
`/:id/reject` — platform admin only), `/api/users`, `/api/roles` (+ permission catalogue),
`/api/definitions`, `/api/instances` (+ `/mine`, `/tasks`, `/:id/action`, `/:id/resubmit`),
`/api/notifications`, `/api/emails`, `/api/dashboard/stats`, `/api/audit`.

## 10. Default configuration (seed)

### Roles → permissions

| Permission | Super Admin | Owner | Director | Manager | Admin | Employee |
|---|---|---|---|---|---|---|
| users.manage | ✓ | | | | | |
| roles.manage | ✓ | | | | | |
| definitions.manage | | ✓ | | ✓ | ✓ | |
| instances.initiate | | ✓ | ✓ | ✓ | ✓ | ✓ |
| instances.act | | ✓ | ✓ | ✓ | ✓ | ✓ |
| instances.view_all | | ✓ | ✓ | ✓ | ✓ | |
| audit.view | | ✓ | ✓ | ✓ | | |

### Seeded process templates

| Key | Template | Category | Approval chain |
|---|---|---|---|
| LR | Leave Request | Staff & HR | Admin review → Manager approval |
| PR | Purchase Requisition | Finance | Admin review → Manager approval → Budget approval (Director/Owner) |
| FT | Travel Request | Events | Manager approval → Director sign-off (Director/Owner) |
| MR | Facilities Request | Operations | Admin action |
| EQ | Expense Claim | Academic | Manager moderation |

The platform additionally supports — via the designer, without code — processes such as:
expense reimbursement, petty cash, budget approvals, fee waivers/scholarships, lesson-plan
approval, result approval, grade changes, timetable changes, admissions, transfers,
disciplinary workflows, venue booking, equipment checkout, IT support, incident reports,
event and guest-speaker approvals, and parent-circular sign-off.

## 11. Release plan & roadmap

| Version | Scope | Status |
|---|---|---|
| v1.0 | FR-1 to FR-36 — RBAC, designer, engine, queues, notifications, dashboard, audit, seed data | Shipped 11 Aug 2026 |
| v1.1 | Multi-organisation tenancy with platform onboarding; email notification delivery via a durable outbox; email delivery-health screen; self-service password reset with session revocation; PDF export, print and copy-link (§7.10) | In progress |
| v1.1 (remaining) | File attachments on requests; CSV export of All requests | Planned |
| v1.2 | Organisation self-onboarding: public registration for owners/administrators, email verification by expiring OTP, platform review queue with approve/reject (FR-41 to FR-50, §7.11) | In progress |
| v1.3 | Parallel approvers and conditional branches; SLA timers, reminders, escalation; approval delegation | Planned |
| v2.0 | Reporting & analytics; SSO (Google Workspace / Microsoft); parent/student-facing request types | Planned |

## 12. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Staff continue using paper side-channels | Medium | High | Leadership mandate; the five most-used processes seeded; ≤ 3-click submission |
| Mis-configured roles grant excessive access | Medium | High | Permission matrix UI, locked Super Admin role, audit log review |
| Single-approver bottleneck when someone is away | High | Medium | Multiple roles per step supported today; delegation and escalation in v1.2 |
| Notifications missed (in-app only) | Medium | Medium | Email delivery scheduled for v1.1 |
| Data loss on self-hosted MongoDB | Low | High | Documented backup guidance; managed Atlas as the recommended option |
| Bogus or duplicate organisations registered through public signup | Medium | Medium | Nothing is live before a human approves it; email ownership proved by OTP; duplicate organisation names refused case-insensitively; rate limits per address and per IP |
| Review queue not watched, leaving real organisations waiting | Medium | High | Every platform administrator is emailed on submission, and the console opens on the queue with a count |

## 13. Open questions

1. Hosting model: per-organisation self-hosted instance vs. managed cloud (and, later, multi-tenant)?
2. Retention policy for completed requests and audit entries — how long, and who may purge?
3. Should approvers ever be allowed to amend request data, or only initiators (current behaviour)?
4. Per-organisation branding/white-labelling — needed for v1.x?
5. What turnaround should we commit to for reviewing a registration, and who is on the rota?
6. Should an approved organisation be able to invite a second Super Admin, or does the platform
   remain the only route to one?

## Appendix A — Demo environment

Local URL `http://localhost:4200` (API `http://localhost:4000`). All passwords `Passw0rd!`:
`superadmin@northwind.test`, `owner@northwind.test`, `director@northwind.test`,
`manager@northwind.test`, `admin@northwind.test`, `employee@northwind.test`.

## Appendix B — Glossary

- **Process definition** — the reusable template: form fields + approval steps.
- **Request (instance)** — one submitted run of a process, e.g. `FT-0001`.
- **Step** — a stage in the chain, owned by one or more roles.
- **Return** — send a request back to its initiator for changes (non-terminal).
- **Snapshot** — the frozen copy of a definition stored inside each request.
- **Permission** — an atomic capability string checked by the API and UI.
- **Role** — a named, editable set of permissions assigned to users.
