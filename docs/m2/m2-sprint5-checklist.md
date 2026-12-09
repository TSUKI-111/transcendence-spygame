# M2 — Sprint 5 verification checklist

## Purpose

Verify authentication, authorization, profile, friendships and presence.
Record the tested version, environment, results and remaining limitations.

## Status rules

- PASS: verified within the scope and environment recorded below.
- FAIL: an observed defect remains unresolved.
- PENDING: verification or evidence is still missing.
- BLOCKED: a dependency or product decision is missing.

A passing result on a feature branch is not automatically a release
candidate sign-off.

## Integration status

- PR #58: initial displayName validation.
- PR #64: displayName normalization and database uniqueness integration.
- PR #65: disconnect existing sockets when their session expires.
- PR #66: password hashing and salt uniqueness test.
- Main includes PR #66 at commit ffe3783.

The displayName migration is present:
20261203175912_add_display_name_constraints.

It enforces:
- Case-insensitive uniqueness using LOWER(displayName).
- Length of 3–20 Unicode code points.
- NFC-normalized storage.
- Trimmed storage.

LOWER() uses the database collation; it is not full Unicode case folding.
Character restrictions and emoji rejection require separate API validation.

## Recorded evidence

### E1 — Authentication and session regression tests

Reported passing run:
- test/auth.e2e-spec.ts: 5 tests.
- test/ws-auth.e2e-spec.ts: 9 tests.
- test/friends.e2e-spec.ts: 1 test.
- test/presence.e2e-spec.ts: 1 test.
- Total: 16 passing tests across 4 files.

Environment:
- Docker Compose project: spygame-m2.
- Database: transcendence_test.
- All 10 migrations applied.
- Includes an existing-socket session expiry test.

The exact HEAD was not captured alongside this run.
Do not attribute this run to the final release candidate.

### E2 — Password hashing test

- File: test/password.service.spec.ts.
- Result: 1 passing test.
- Verifies Argon2id, distinct salts and password verification.
- Test committed as 9d0db60 and merged through PR #66.

### E3 — Friends and presence regression tests

- Date: 2026-12-04.
- Working tree: clean.
- Recorded HEAD: 9d0db60.
- Docker Compose project: spygame-m2.
- Database: transcendence_test.
- All 10 migrations applied; no pending migrations.
- test/friends.e2e-spec.ts: 1 passing test.
- test/presence.e2e-spec.ts: 1 passing test.

These tests verify backend behavior, not browser rendering.

### E4 — Manual HTTPS browser verification

- Date: 2026-12-04.
- Browser: Chrome on macOS.
- URL: https://localhost:8443.
- Stack: frontend and backend behind Nginx.
- Exact deployed image/source correspondence was not recorded.

Observed authentication sequence:
- Registration: HTTP 201.
- Login: HTTP 200.
- Authenticated GET /api/auth/me: HTTP 200.
- Logout: HTTP 200.
- GET /api/auth/me after logout: HTTP 401.

The user also confirmed that profile changes persist after reloading.

During the observed authentication window:
- Shared Nginx logs contained no passwords, cookies or session tokens.
- Backend logs contained no output.

This is a scoped observation, not a complete audit of every log path.

## Verification results

| Check | Status | Evidence / remaining work |
|---|---|---|
| Registration, login and protected profile access | PASS | E1 and E4 |
| Invalid credentials and missing/invalid session rejected | PASS | E1; browser 401 responses in E4 |
| Expired sessions rejected by HTTP and new Socket.IO connections | PASS | E1 |
| Existing sockets disconnected at session expiry | PASS | E1, dedicated expiry test |
| Logout revokes the session and disconnects its sockets | PASS | E1 and E3; HTTP refusal also verified in E4 |
| Other sessions remain valid after logout of one session | PASS | Presence session-isolation scenario |
| Public auth responses contain only expected fields | PASS | Exact response assertions in auth E2E tests |
| Observed authentication logs contain no session secrets or passwords | PASS | E4, limited to the recorded window |
| Sensitive-data exposure across other endpoints and error logs | PENDING | Broader review still required |
| Password hashing uses Argon2id with distinct salts | PASS | E2 |
| Invalid email, short password and unexpected fields rejected | PENDING | Record explicit coverage for all three cases |
| Frontend password confirmation blocks submission on mismatch | FAIL | Reviewed RegisterPage lacked a return after mismatch; fix and retest |
| Frontend API errors are clear and accurate | PENDING | Verify validation, credentials and displayName conflict messages |
| displayName normalization and length validation | PASS | E1, normalization and boundary scenarios |
| Case-insensitive name conflicts return 409 on registration and update | PASS | DisplayName integration tests in E1 |
| Unchanged-name and capitalization-only updates succeed | PASS | DisplayName integration tests in E1 |
| Rejected profile updates leave stored data unchanged | PASS | E1 |
| Profile modification persists after browser reload | PASS | User confirmation in E4 |
| Identity comes from the verified session | PASS | Auth isolation and WebSocket identity scenarios |
| Users cannot modify another user's profile or friendships | PASS | E1 and E3 |
| Untrusted mutation and Socket.IO origins rejected | PENDING | WS coverage recorded; attach explicit HTTP mutation-origin evidence |
| Avatar validation and public response compatibility | PASS | Avatar scenarios in E1 |
| Every supported avatar renders and missing avatar uses fallback | PENDING | Complete frontend verification |
| Names and avatars display correctly in rooms and chat | PENDING | Coordinate with M3/M4 |
| Friend lists are reciprocal and unrelated users cannot remove them | PASS | E3 |
| Presence remains online while another valid socket remains | PASS | E3 |
| Last socket closure changes presence to offline | PASS | E3 |
| Browser closure eventually shows offline in the interface | PENDING | Record a specific browser scenario |
| Removed friends disappear from presence results | PENDING | Record explicit evidence |
| Rate limiting and security headers are compatible with login | PENDING | Coordinate with M5 |
| Avatar upload, validation, storage and display | PENDING | Required by Sprint 4; implementation and integration tests remain pending |

## Open dependencies and limitations

- Team confirmed that avatar upload is required by Sprint 4.
  Preset avatars alone do not satisfy this requirement.
  Upload implementation and integration verification remain pending.- M3: fix and retest password-confirmation submission behavior.
- M3: verify frontend error messages, including displayName conflicts.
- M2/M3/M5: finalize and verify the displayName character policy.
- M3/M4: verify names and avatars in rooms and chat.
- M5: confirm rate limiting, security headers and database locale checks.
- Session connection tracking and presence are in-memory and process-local.
  Multiple backend instances require shared coordination.
- Final release verification must identify the deployed release candidate.

## Evidence recording

For each additional verification, record:
- Date.
- Git commit or release tag.
- Deployed version where applicable.
- Environment and browser.
- Scenario and expected result.
- Actual result.
- Sanitized log, screenshot or issue reference.

Never attach passwords, raw session cookies or database credentials.

## Documentation and evaluation

- [ ] Authentication, profile, friends and presence documented in English.
- [x] Historical social-model proposal distinguished from the delivered API.
- [ ] API documentation updated for NFC normalization and database constraints.
- [ ] Known limitations and unresolved decisions documented completely.
- [ ] Individual M2 contributions described.
- [ ] AI assistance, human review and executed tests described accurately.
- [ ] Documentation reviewed by a teammate.
- [ ] M2 can explain the HTTP request and session lifecycles.
- [ ] M2 can explain WebSocket authentication, logout and session expiry.
- [ ] M2 completes a small code change during an evaluation drill.

## Completion

Final M2 sign-off requires:
- Verification on the identified release candidate.
- Resolution of required dependencies and known defects.
- Completed documentation and teammate review.
- Completed evaluation drill.

The recorded passing tests do not by themselves close the entire project.