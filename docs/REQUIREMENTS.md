# Product Requirements

> Version: 1.0 | Baseline: 2026-12-07 | Status: Baseline with open academic/technical dependencies
> Project codename: i-serve | Product name: TBD | Source register and status vocabulary: [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md)

## 1. Purpose and Scope

Specify observable product behavior for the responsive AI-assisted English learning web application supporting *Beyond the Menu*. This is the implementation and QA baseline, not an expansion of the signed proposal. `C` = CONTRACTUAL (S1); `I` = INTERNAL (S7); `P` = PROPOSED. OPEN/BLOCKED items appear in §10. An internal decision is not evidence of client approval; validate material or academic changes with the appropriate owner.

In scope: six modules below, three independently assessed voice activities, lecturer content management and research monitoring. Implement and test two researcher-selected units/scenarios initially; support additional units/scenarios through the existing content model.

Out of scope: full textbook digitization, writing submissions, reservation/order/payment systems, peer feedback or reflection submission, permanent recording archive, native mobile apps, gamification, external LMS integration, complex rubric builder and direct Excel/PDF export. Additional requirements follow change control.

## 2. Roles and Learning Model

| Capability | Student | Lecturer |
|---|---|---|
| Register / sign in | Self-register; Google or email/password | Provisioned/invited account; Google or email/password |
| View learning content | Published, available content | Manage content and availability |
| Practice and review results | Own sessions and results | Monitor student results |
| Manage users | Own account/session access | Manage student accounts/status; invite lecturers |
| Research monitoring/export | No access | All students during pilot; authorized CSV export |

Role names: Student (Mahasiswa), Lecturer (Dosen). No third administrator role. Provisioning mechanisms must not create a student-accessible privilege escalation path.

```mermaid
flowchart TD
    U[Unit] -->|contains one or more| S[Scenario]
    U --> M[Learning material]
    S --> C[Conversation - optional]
    S --> A[Activity - optional]
    S --> V[Language Boost - optional]
    C --> T[Practice session / attempt]
    A --> T
    V --> T
    T --> R[Activity-specific result]
```

This conceptual hierarchy is internal, not a database schema. Unit/Scenario organize content; Activity type identifies a distinct workflow. A session records one student's attempt at one configured activity; Vocab item retries are sub-attempts, not new full sessions. See open dependencies for scoring and persistence details.

## 3. Functional Requirements and Acceptance Criteria

Each row contains an implementation requirement and its minimum observable acceptance check. Grouped checks remain traceable to their unique IDs. A check dependent on an OPEN academic decision must use labeled fixtures until approved criteria exist.

### M01 — Core System & User Management (S1 §4.1, §3; S7 Q5–8)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-101 C | Provide responsive web foundation with modern, intuitive UI and dominant purple aligned with FBSB UNY. | Core workflows are usable on agreed mobile/desktop browsers and conform to the approved visual design. |
| FR-102 C | Support registration, login and logout using Google or email/password. | Each supported authentication flow succeeds with valid credentials; invalid access is rejected; logout invalidates the app session. |
| FR-103 C+I | Allow Student self-registration and immediate activation after successful registration, without Lecturer approval. | A successfully registered Student can access authorized learning features without an approval queue; cannot choose Lecturer role. |
| FR-104 I | Provision the first Lecturer through a restricted internal process and invite subsequent Lecturers. A valid invitation may create the Lecturer account directly (name and password only), with the email and role taken from the invitation; an existing eligible Student may instead sign in and explicitly accept the invitation. | An authorized provisioning/invitation flow creates a Lecturer, and a new invitee can reach the Lecturer workspace without first registering as a Student; ordinary public registration still creates only Students and cannot grant this role. |
| FR-105 C | Support account and status management and enforce Student/Lecturer permissions. | Lecturer can manage accounts/status; restricted users and direct unauthorized requests are denied protected actions. |
| FR-106 C | Support password reset and secure session management. | Valid reset flow permits password recovery; invalid/expired recovery credentials and invalid sessions do not grant access. |
| FR-107 I | Support English and Indonesian UI with language switcher. | Both locales are selectable and supported UI labels/messages follow the chosen locale; English exercise content remains unchanged. |
| FR-108 I | Persist authenticated application appearance (Dark default, Light optional) as an account preference, with one control in Account Settings and no public switcher. | Authenticated Student and Lecturer surfaces render the saved appearance on first paint and after refresh/sign-in on another device; unsupported values are rejected; public landing, authentication pages and transactional emails never change appearance. |

**FR-104 supersession:** The earlier constraint that an invitee "must register as Student first" before being promoted is **SUPERSEDED** by the project lead's decision recorded in [ADR-050](DECISIONS.md). Direct invitation-based Lecturer account creation is now allowed; public registration remains Student-only. Existing eligible Student promotion and the practice-history restriction remain in force.

**FR-106 traceability:** Native password recovery is implemented and recorded in [ADR-053](DECISIONS.md): allowlisted `POST /api/auth/request-password-reset` and `POST /api/auth/reset-password`, a 30-minute single-use token, generic responses that do not reveal whether an address exists, and revocation of every session on reset. `O-09` keeps only its operational prerequisites **OPEN** (SPF/DKIM/DMARC, credential rotation, retention, shared limiter); Google authentication and account linking are resolved by [ADR-062](DECISIONS.md) and verification by [ADR-054](DECISIONS.md). Connecting Google requires only the authenticated session; disconnect and initial password set keep fresh reauthentication ([ADR-079](DECISIONS.md)).
**FR-102 verification traceability:** Student email registration now returns no session and sends a 24-hour verification link; sign-in on an unverified account returns HTTP 403 `Email not verified`, and every protected page/API boundary except the `GET /api/v1/me` profile shell denies it with `EMAIL_NOT_VERIFIED` ([ADR-054](DECISIONS.md)). The profile row is still created active immediately, consistent with FR-103, but workspace access waits for confirmed ownership. Google authentication and explicit account linking are resolved by [ADR-062](DECISIONS.md): `openid email profile` scopes, online access, encrypted tokens, explicit-only linking, authoritative-email verification and the last-method invariant. `O-09` stays **OPEN** only for its operational prerequisites.

**FR-106 verification traceability:** The verification gate is part of secure session management: confirmation does not issue a session, unverified identities cannot reach protected sessions, and the confirmation page is client-driven so link scanners cannot verify an address. Password recovery behaviour remains owned by its separate requirement scope; `/send-verification-email` is allowlisted and rate limited per [ADR-054](DECISIONS.md). First-time password creation for a Google-only account and session revocation after sensitive mutations are recorded in [ADR-062](DECISIONS.md).

### M02 — Learning Content & Scenario Management (S1 §4.2, §4.7; S7 Q9–14, Q20)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-201 C+I | Lecturer manages units, materials and multiple scenarios per unit; supports rich text, images, tables and external media links. | Authorized Lecturer can create/edit/manage content and availability; valid supported content renders for students. |
| FR-202 C | Manage Conversation reference dialogues, context, roles, objectives, meaning and rules. | Saved scenario data can be retrieved and supplied to its Conversation session. |
| FR-203 C | Manage Activity question banks with questions and reference answers/expected answer points. | Lecturer can maintain questions and expected answer data; only eligible questions enter a practice session. |
| FR-204 C | Manage Vocab reference words, phrases or sentences. | Lecturer can maintain reference texts for selection and pronunciation assessment. |
| FR-205 C | Configure learning parameters and activity availability per content configuration. | Any combination of supported activity types is possible; activities without content or disabled activities are not offered. |
| FR-206 I | Use Draft/Published status with readiness validation. | Draft content is not accessible to students; published content is available only when enabled and valid; invalid activity publication is rejected. |
| FR-207 I | Enforce a minimum of five valid eligible questions before publishing an Activity. | With fewer than five valid questions, publication of that Activity fails; unrelated valid activities remain available where configured. |
| FR-208 I | Permit free selection of available units and activities without prerequisites. | Student can select any published, enabled, valid activity without completing another unit first. |
| FR-209 C | Support addition of units/scenarios via management features beyond the two initial implementations. | A Lecturer can add a new valid unit/scenario using existing activity types without a code change specific to that content. |
| FR-210 P | Manage global Student dashboard banners. | Authorized Lecturer can create, edit, order, activate and delete up to five banners; the Student dashboard shows only active banners and hides the carousel when none are active. |
| FR-211 I | Manage the public Privacy Policy and Terms of Service content. | Authorized Lecturer can edit and save bilingual rich-text content for each legal document; public pages show the saved content with locale fallback and an illustrated empty state when both locales are empty. |

### M03 — Meet the Guest & Role-Play (S1 §4.3; S7 Q15–19)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-301 C | Capture and process Student microphone audio; produce audible AI responses. | Supported device can submit speech and play the Virtual Guest response; microphone/audio failures are handled visibly. |
| FR-302 C | Generate dynamic responses grounded in scenario reference, context, roles, objectives, meaning and rules, not a rigid script. | Representative variations in Student replies yield relevant guest responses within the scenario and its approved facts/rules. |
| FR-303 C | Manage session context and monitor objective completion. | Multi-turn interaction retains relevant context; completion is evaluated against scenario objectives. |
| FR-304 C+I | Manage interaction state and scenario-defined initiator (AI or Student). | Session follows its configured initiator and exposes understandable interaction status. |
| FR-305 I | End a session through Finish, objective completion, inactivity or maximum duration. | Each configured terminal condition stops further conversation and finalizes the session once; exact timing and incomplete-session assessment policy remain open. |
| FR-306 C | Evaluate completed Conversation sessions after the session using academic rubric; calculate score and written feedback. | Final result follows the approved rubric and is associated with the correct attempt; no final score is fabricated on assessment failure. |
| FR-307 C | Handle audio and AI service failures. | Permission, network, timeout and provider failures produce a recoverable or clearly terminated state without duplicate final results. |

Conversation uses natural full-duplex voice interaction, Student interruption of AI speech (barge-in), scenario-configurable initiator, a backend WebSocket proxy with a dedicated realtime gateway, and asynchronous post-session assessment (`INTERNAL` per [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) CON-01–04/12 and [ARCHITECTURE.md](ARCHITECTURE.md) SYS-11). Transcript visibility, transcript persistence, exact inactivity/maximum-duration limits, objective validation details and incomplete-session assessment policy remain `OPEN`.

### M04 — Catch the Point & Spoken Response Assessment (S1 §4.4; S7 Q20–22)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-401 C | Randomly select exactly five distinct questions from the configured eligible bank per session. | Each started valid session has five unique source question IDs; no AI-generated substitution or duplicate is introduced. |
| FR-402 C | Deliver questions as audio and capture/process spoken answers. | Each selected question can be heard and the Student's spoken answer is associated with that question. |
| FR-403 C | Manage question sequence, progress and session completion. | Progress reflects answered questions; the completed five-answer session retains the correct question-answer mapping. |
| FR-404 C | Evaluate all answers after the five questions are answered, based on question context and academic rubric. | Final assessment is produced only after all required answers; score and written feedback reflect approved criteria. |
| FR-405 C | Permit repeat sessions with varied question combinations when the eligible bank allows. | Repeating sessions draws from the eligible bank, allowing different combinations where possible; no guarantee of globally unique sets. |

Replay and re-recording policies, answer time limits and incomplete-attempt behavior require researcher confirmation. Technical failures are distinct from academic attempts and must not silently consume academic retries.

### M05 — Language Boost & Pronunciation Practice (S1 §4.5; S7 Q23–24)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-501 C | Select and display reference words, phrases or sentences from the configured content pool. | Each presented item belongs to the eligible pool and is paired with its correct reference text. |
| FR-502 C | Capture Student reading audio and assess pronunciation against the reference text. | Valid audio is assessed against the selected reference; result and feedback are displayed for the item. |
| FR-503 C | Check approved minimum standard and allow re-reading when below it. | Below-threshold reading follows the approved retry rule; meeting threshold follows the approved progression rule. |
| FR-504 C+I | Support configured item count and retry rules; Lecturer can manage permitted training parameters while scoring formula remains system-configured. | Valid authorized parameter changes affect new sessions; unapproved scoring formula changes are not possible through the Lecturer UI. |
| FR-505 C | Calculate Language Boost score according to the approved rule. | Session score matches the approved aggregation for the recorded item outcomes and retries. |
| FR-506 C | Permit repeat sessions with content variation when the pool allows. | Repeated sessions select from valid reference texts and allow variation when sufficient content exists. |

Item count, assessment aspects, minimum score, retry limit, exhaustion behavior and aggregation are not invented by developers. Final validation of FR-503–505 is blocked until approved rules are available.

> Activity display names follow `ADR-071`: **Meet the Guest**, **Catch the Point** and **Language Boost**. Technical identifiers (`conversation`, `activity`, `vocab_focus`), routes, slugs and stored enum values are unchanged; those identifiers remain the authoritative contract.

### M06 — Learning Results & Research Monitoring (S1 §4.6; S7 Q7, Q26–30)

| ID / status | Requirement | Acceptance criterion |
|---|---|---|
| FR-601 C+I | Persist completed attempts for all three activity types; record failed/cancelled session status separately. | Completed attempts appear once in history; failed/cancelled status is distinguishable and not represented as a successful scored attempt. |
| FR-602 C | Record Student association, unit, scenario, activity type and practice time. | Each result is attributable to the correct Student, content and session. |
| FR-603 C | Present independent scores, written feedback and assessment details. | Each activity result is shown separately; no unsupported combined score is calculated. |
| FR-604 C | Provide Student result history and details. | Student can view their own eligible attempts/results and cannot retrieve another Student's data. |
| FR-605 C+I | Provide Lecturer monitoring, Student/activity lists and detailed results for all students during pilot. | Authorized Lecturer can inspect Student results across the pilot; Student cannot access Lecturer monitoring. |
| FR-606 C | Filter monitoring by Student, unit, activity type and period. | Individual and combined filters return matching records only. |
| FR-607 C | Export authorized learning results in CSV for research. | Valid CSV opens in standard analysis tools and includes the agreed dataset fields and scope; exact columns/granularity remain open. |
| FR-608 I | Associate results with content, rubric, prompt and model versions. | A historical result remains attributable to the versions used at assessment time after configuration changes. |
| FR-609 I | Provide embedded learning statistics for Students and authorized Lecturers within existing learning, dashboard, user detail and results pages, according to [sitemap.yaml](sitemap.yaml) and approved statistic definitions. | Students view own overall, per-unit and per-activity statistics and authorized Lecturers view pilot-wide, per-Student, per-unit, per-scenario and per-activity statistics in existing pages with no separate Analytics/Statistics route; access respects role, ownership and pilot scope; statistics use eligible comparable records only, keep activity scores independent, and do not misrepresent failed, cancelled, pending or insufficient-evidence outcomes as successful scored attempts or zero scores. |

## 4. Cross-Activity Business Rules and Assessment

| ID / status | Rule and acceptance check |
|---|---|
| BR-001 C | All three activities are independently optional; no content means no available practice entry. Verify each availability combination. |
| BR-002 C+I | Scoring follows researcher-approved criteria, aspects, weights and rules; rubrics are system configuration rather than a complex rubric builder. Validate with approved examples. |
| BR-003 C | Conversation and Activity final assessment occur after session completion; Vocab evaluates readings and computes a separate session score. Verify timing and score independence. |
| BR-004 I | Completed historical results retain their assessment context; updates affect new attempts rather than silently rewriting old results. Verify after content/rubric change. |
| BR-005 I | The backend validates provider assessment evidence and judgments against the applicable approved rubric and output constraints. Deterministic score calculations, weighting, aggregation, classification and threshold rules are computed by application logic according to researcher-approved formulas; provider outputs and client-supplied scores are not accepted as authoritative final academic results. Verify that invalid provider output cannot produce a valid final score, approved formulas produce deterministic results, Conversation `NE` withholds overall score and CEFR estimate when required evidence is insufficient, Language Boost Gemini feedback cannot alter calculated scores, and results remain independent across activities. |
| BR-006 C+I | No permanent voice recordings; transcript persistence requires approval. Verify raw audio is excluded from permanent results, logs and backups. |

## 5. Non-Functional Requirements

| ID / status | Requirement and verification |
|---|---|
| NFR-001 C | Responsive, usable web UI aligned with FBSB UNY purple identity; verify agreed viewport/browser and visual acceptance matrix. |
| NFR-002 C+I | Bilingual UI and English exercise content; verify both locales across supported journeys. |
| NFR-003 C | Secure authentication, authorization, account/session controls and confidentiality; test unauthorized direct access and disabled accounts. |
| NFR-004 C | Handle audio/provider failures without misleading success or corrupt results; verify error and recovery paths. |
| NFR-005 C | Minimize audio processing/storage lifetime; no permanent audio retention; verify temporary storage, logging and backups. |
| NFR-006 P | Establish measurable latency, concurrency, accessibility, backup/restore and reliability targets after PoC/design; record evidence in test strategy. |
| NFR-007 I+P | Maintain assessment traceability (I); define consistency/quality metrics and human-reviewed benchmarks with researcher (P). |
| NFR-008 I | Public landing page meets Lighthouse mobile thresholds on a production build: Performance, Accessibility, Best Practices and SEO each > 90, with > 95 as the target. Verify with Lighthouse against `next start` and record the report, version and date as evidence. |

## 6. User Journeys

Student: register/sign in → select published unit/scenario → select available activity → microphone practice → complete and assess → view independent score/feedback → review history or repeat. Lecturer: sign in → manage users/content → validate and publish activities → monitor/filter results → inspect detail → export CSV. Detailed screens/routes belong to [DESIGN.md](DESIGN.md) and [sitemap.yaml](sitemap.yaml).

## 7. Failure and Data Handling

- Proposed session lifecycle: in progress → completed/failed/cancelled, with assessment state tracked distinctly from interaction state; exact transitions follow AI/system design.
- Reject invalid/unavailable content and unauthorized requests; do not expose draft data, another student's results or private scoring configuration to students.
- Handle microphone denial, silence, interrupted playback, network/provider failure and duplicate submissions; do not fabricate scores or mark incomplete Activity sessions as completed.
- Preserve completed result integrity and version identifiers; define retries, idempotency and recovery in architecture/API and testing documents.
- Do not infer actual table/menu/service facts from unrelated sample charts or let AI invent facts needed for academic grading.

## 8. Research Data and Privacy

Required result data: Student association, unit/scenario, activity type, timestamp, attempt history, score, feedback and assessment detail. Internal traceability adds content/rubric/prompt/model versions and failed/cancelled status. Retention follows the research period specified by the client; exact duration, deletion, consent, transcript handling, provider policies and CSV fields require confirmation. Raw voice is temporary only; external recording evidence in the book is not an in-app archive requirement. Use synthetic data for development until real data processing is authorized.

Verify access separately for each use. A Student can retrieve an eligible saved result. A Lecturer can inspect results within the authorized scope. Research export requires its own approval and eligibility checks. The synthetic CSV path in ADR-108 cannot demonstrate participant export readiness.

## 9. Delivery and Acceptance

Initial release covers all six software modules and the two agreed units/scenarios. Week 4 functional prototype supports client/promoter evaluation; week 8 final acceptance requires functional testing, agreed academic validation, regression, UAT, deployment readiness, documentation and handover. The client receives authorized source code, configuration/access, database/data and relevant documents/assets after agreed handover conditions. Support in-scope bugs through pilot, at most one month after handover. Detailed tests map to FR/BR/NFR IDs in [TEST_STRATEGY.md](TEST_STRATEGY.md); AI benchmarks and academic calibration belong in [AI_EVALUATION.md](AI_EVALUATION.md).

## 10. Open Decisions and Dependencies

| ID | Status | Owner | Decision / affected requirements |
|---|---|---|---|
| O-01 | OPEN | Researcher | Unit 2 & Unit 5 selected as the two initial pilot units (`ADR-043`) with Conversation and Vocab packages supplied. Catch the Point question banks for Unit 2 & Unit 5 were supplied on 2026-12-13, indexed with expected answers ([docs/academic/README.md](academic/README.md)), persisted with category metadata (`ADR-082`/`ADR-083`), and seeded with reviewed staging audio (`ADR-121`). Researcher validation of scoring basis/session composition/modality, Unit 2 Indonesian vocab glosses, and Unit 5 standalone prompt/facts remain `OPEN` (FR-201–209, FR-302). |
| O-02 | OPEN | Researcher | Vocab text pools for Unit 2 & Unit 5 supplied; Catch the Point question banks and expected answers were supplied on 2026-12-13, persisted with category metadata (`ADR-082`/`ADR-083`), and seeded with reviewed staging audio (`ADR-121`). Researcher validation of scoring basis, session composition, and modality remains `OPEN` (FR-203–204, FR-401, FR-501). |
| O-03 | BLOCKED | Researcher + team | Cross-activity rubric allocation confirmed (`ADR-043`: 6-dimension iSERVE CEFR for M03 & M04 Option 2; length-adaptive pronunciation for M05 Option 1); validation of weights/cut scores, Vocab numeric formulas, and human-rated calibration samples remain pending; the application no longer blocks scores on this item (`ADR-118`) (FR-306, FR-404, FR-503–505). |
| O-04 | OPEN | Team + researcher | Transcript UI, transcript persistence, inactivity/max-duration alignment (`5–8`/`8–10` min in Unit 2 & 5 vs operational cap), objective validation details and incomplete-session assessment (FR-301–307); full-duplex voice, barge-in, scenario-configurable initiator and backend WebSocket proxy are confirmed (`INTERNAL`). |
| O-05 | OPEN | Researcher | Activity question replay, answer re-recording, answer limits and incomplete-attempt policy; final policy for mixed True/False and spoken packages (provisional working default `ADR-125`: True/False is reported separately as a comprehension check and does not affect the 6-dimension CEFR speaking score computed over the spoken slots, pending researcher sign-off; boolean-only sessions remain withheld per `ADR-118`) (FR-402–404). |
| O-06 | OPEN | Researcher | Vocab Option 1 length-adaptive model confirmed (`ADR-043`); 2-word phrase rule, item count, numeric threshold, retry limits, exhaustion action and aggregation remain pending; the current build uses Lecturer-set limits and a plain average (`ADR-118`) (`BLOCKED` on numeric scoring validation by O-03) (FR-503–506). |
| O-07 | OPEN | Researcher + team | Transcript persistence, exact retention/deletion and external recording evidence; in-app consent is replaced by the registration notice (`ADR-118`); provider data handling (BR-006, NFR-005, §8). |
| O-08 | OPEN | Researcher | CSV columns, format, export granularity and required assessment evidence (FR-603, FR-607). |
| O-09 | OPEN | Team | Account linking, status transitions and locale persistence (FR-102–107). Student email verification, the confirmation page, resend and the server-side access boundary are resolved by `ADR-054`; the invitation transport, direct registration, continuation, delivery/idempotency lifecycle and practice-history restriction are resolved by `ADR-047`/`ADR-050`. Google authentication and explicit account linking are resolved by `ADR-062` (FR-102). Per-account display and day-boundary time zone (`Asia/Jakarta`, `Asia/Makassar`, `Asia/Jayapura`) is resolved by `ADR-123`. The operational prerequisites (SPF/DKIM/DMARC, credential rotation, retention, shared limiter) and account-status transitions plus persistent locale remain OPEN. |
| O-10 | OPEN | Researcher + team | Pilot size, workload, latency/concurrency targets and supported browser matrix (NFR-001, NFR-006). |
| O-11 | OPEN | Team | Exact AI model/SDK selections, temporary audio storage, actual VPS sizing, operational limits, credit allocation, recovery policy and `drizzle-orm/bun-sql` compatibility PoC (NFR-004–007); Bun native SQL driver (`DATABASE.md` DB-03), core AI providers and system architecture are selected (`INTERNAL` in [ARCHITECTURE.md](ARCHITECTURE.md), [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md)). |
| O-12 | OPEN | Researcher + team | Material/asset handling details, academic approval and final feedback language (FR-201, FR-608, FR-306/404/502); immutable published-content versioning and slug lifecycle design are selected (`INTERNAL` in [DATABASE.md](DATABASE.md), implementation verification pending). |
| O-13 | OPEN | Researcher + team | Embedded learning statistics definitions: exact metrics, aggregation formulas, eligible attempt definitions, practice-duration measurement, score comparability and applicable academic approval (FR-609); six dedicated persisted aggregate tables and asynchronous `pg-boss` synchronization are selected (`INTERNAL` in [DATABASE.md](DATABASE.md)). |

## 11. Change Control and Traceability

Contractual requirement rows trace to S1 sections in their module headings; internal additions trace to S7 questionnaire numbers. Academic references (S2) guide approved content, not unapproved grading rules. Mark new proposals separately; do not implement scope additions without impact review and required agreement. In-scope minor refinements and bug fixes follow the agreed development process. Record material decisions in [DECISIONS.md](DECISIONS.md); update requirements, design, API, data and test references together. Do not mark OPEN/BLOCKED academic validation as complete until the researcher supplies and approves the dependency.
