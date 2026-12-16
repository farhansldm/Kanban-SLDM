# SLDM Kanban — Implementation Exit Criteria & 5-Day Pilot Acceptance Checklist

Use this checklist in **Staging** prior to starting the 5-day team pilot, and complete the **Rollout Sign-Off** at the conclusion of the pilot.

---

## 1. Automated Verification Suite

- [ ] `npm test` passes 100% of integration suites (`auth-and-rbac`, `task-consistency`, `workflow-and-offboarding`, `backup-recovery`).
- [ ] `npm run build` compiles the React.js SPA cleanly into `dist/client` with zero errors.
- [ ] `npm run test:e2e` passes Desktop Chrome, Mobile viewport, and Keyboard accessibility specs.

---

## 2. Staging Manual Acceptance Checks (Blueprint Section 6)

### A. End-to-End Setup Across All 3 Work Areas
- [ ] Create a **Websites** project with label `Shopify` and create a task inside it.
- [ ] Create a **Marketing** project with labels `TikTok`, `Facebook`, `Instagram`, and `Google Ads` and create a task inside it.
- [ ] Create the **SLDM SEO** project under **Internal** (`In-house`) and create a task inside it.
- [ ] Add a teammate by work email under **People**, sign in as that teammate, assign a card to them, and confirm it appears under **My Tasks**.

### B. Workflow, Mobile & Keyboard Accessibility
- [ ] Move a card between `Pending`, `In Progress`, and `Done` using the card **Move** menu via **keyboard only** (`Tab`, `Enter`, `ArrowDown`, `Enter`).
- [ ] Open the board on a mobile phone (or `< 1024px` viewport), verify the **Pending / In Progress / Done** status tabs and counts, and move a card by touch.
- [ ] Confirm moving an unassigned card into `In Progress` prompts for an active assignee in the same action.
- [ ] Refresh the browser (`F5`) and verify column counts, card positions, and active URL filters are preserved.
- [ ] Reopen a `Done` card back to `In Progress`; confirm `Completed` timestamp clears while the prior completion remains in **Stage & Assignment History**.
- [ ] Archive a project as Admin; confirm it opens with the **Read-only mode** banner, rejects task edits, and preserves all cards when restored.

### C. Access & Permissions
- [ ] Confirm a `Pending` invited work email activates on first verified sign-in.
- [ ] Confirm an uninvited Google account is denied access (`UNINVITED_ACCOUNT`).
- [ ] Confirm a `Member` account cannot create/archive projects or invite/deactivate people (`403 FORBIDDEN`).
- [ ] Deactivate a logged-in `Member` from an Admin session; confirm the deactivated member's next click/refresh immediately returns `UNAUTHORIZED` and a new login returns `INACTIVE_ACCOUNT`.
- [ ] Confirm the sole active `Admin` cannot demote or deactivate themselves (`LAST_ADMIN_PROTECTED`), and provision a second Backup Admin before launch.

### D. Data Integrity & Disaster Recovery
- [ ] Open the same card in two browser windows, save an edit in Window A, then save a different field in Window B; confirm Window B displays the **Version conflict detected** diff alert and successfully reapplies the edited field onto the new version without overwriting Window A's change.
- [ ] Hosting Owner and Backup Admin independently execute a deploy to staging and complete an encrypted backup and isolated recovery drill using the selected hosting guide without the original developer.

---

## 3. Five-Day Pilot Operating Routine (Blueprint Section 7)

* **Named Owners Assigned Prior to Day 1:**
  * **Product Owner:** `___________________________`
  * **Hosting Owner:** `___________________________`
  * **Backup Admin:** `___________________________`
  * **Websites Lead:** `___________________________`
  * **Marketing Lead:** `___________________________`
  * **Internal SEO Lead:** `___________________________`

* **Midweek Pilot Review (Day 3):**
  - [ ] Review **Unassigned intake** chip and triage cards waiting in `Pending`.
  - [ ] Review **Stale ≥ 5d** and **Blocked** chips for stuck `In Progress` cards.
  - [ ] Confirm shared board visibility works for all pilot projects (exclude any confidential client project requiring project-level ACLs until scoped for v2).
  - [ ] Check hosting error logs and D1/SQLite read-write volume.
  - [ ] Log feature requests (comments, reminders, recurring tasks, checklists) into the post-pilot backlog without expanding pilot scope.

---

## 4. Rollout Decision Sign-Off

* **Decision Date:** `YYYY-MM-DD`
* **Outcome:** `[ ] Approved for full SLDM team switch-over` / `[ ] Hold — resolve blockers listed below`
* **Notes / Blocking Fixes Required:**
  `___________________________________________________________________________`
* **Approved By (SLDM Product Owner):** `______________________________________`
