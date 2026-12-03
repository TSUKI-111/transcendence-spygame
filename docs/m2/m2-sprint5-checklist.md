# M2 — Sprint 5 verification checklist

## Purpose

Verify authentication, authorization, profile, friendships and presence
on the team's release candidate. Record evidence and fix defects.
Do not introduce new features.

## Status rules

- PASS: verified on the recorded commit and environment.
- FAIL: tested and incorrect; link the issue and its severity.
- PENDING: not yet verified on the release candidate.
- BLOCKED: a dependency or product decision is missing.

Previous test results are evidence of earlier work, not a final release sign-off.

## Previous evidence

M2 reported 14 passing E2E tests across:
- test/auth.e2e-spec.ts: 4 tests
- test/ws-auth.e2e-spec.ts: 8 tests
- test/friends.e2e-spec.ts: 1 test
- test/presence.e2e-spec.ts: 1 test

These results were obtained on the displayName feature branch.
Record the exact tested commit when attaching the logs.

The displayName API changes were merged into main through PR #58.
The merge commit is c5f206a. This does not establish that the
database uniqueness migration is present or verified.

## Open dependencies

- M5: displayName migration, finalized normalization and constraint rules.
- M2/M5: real registration and profile-update uniqueness conflict tests.
- Team: confirm whether preset avatars replace the upload requirement.
- M3/M4: verify public names and avatars in the interface, rooms and chat.

## Release verification

| Check | Status | Evidence / issue |
|---|---|---|
| Registration, login and protected profile access | PENDING | |
| Invalid credentials and missing/invalid session rejected | PENDING | |
| Expired sessions rejected by HTTP and new Socket.IO connections | PENDING | |
| Logout revokes the session and disconnects its existing sockets | PENDING | |
| Other sessions remain valid after logout of one session | PENDING | |
| Password hashes and session secrets absent from API response bodies and logs | PENDING | |
| Password hashing uses Argon2id with a salt | PENDING | |
| Invalid email, short password and unexpected fields rejected | PENDING | |
| Frontend password confirmation and API errors handled correctly | PENDING | |
| displayName trimmed and validated at 3–20 characters | PENDING | |
| Case-insensitive name conflicts return 409 on registration and update | BLOCKED | Waiting for M5 migration |
| Saving one's own unchanged displayName succeeds | BLOCKED | Verify with uniqueness constraint |
| Rejected profile updates leave stored data unchanged | PENDING | |
| User identity comes from the verified session | PENDING | |
| Users cannot modify another user's profile or relationships | PENDING | |
| Untrusted mutation origins and Socket.IO origins rejected | PENDING | |
| Avatar IDs 1–8 accepted; invalid types and values rejected | PENDING | |
| Missing avatar uses the frontend fallback; selection persists | PENDING | |
| Names and avatars display correctly in rooms and chat | PENDING | |
| Friend lists are reciprocal; unrelated users cannot remove the relationship | PENDING | |
| Presence remains online while at least one valid socket is connected | PENDING | |
| Last socket closure and browser closure eventually show offline | PENDING | |
| Removed friends disappear from presence results | PENDING | |
| Rate limiting and security headers do not break normal login | PENDING | Coordinate with M5 |

## Execution record

For each verification session, record:
- Date
- Git commit or release tag
- Environment and browser
- Scenario and expected result
- Actual result: PASS, FAIL or BLOCKED
- Log, screenshot or issue reference

Never attach raw session cookies, passwords or database credentials.

## Documentation and evaluation

- [ ] Authentication, users, profile, friends and presence documented in English.
- [ ] Current API contracts distinguished from historical proposals.
- [ ] Known limitations and unresolved decisions documented.
- [ ] Individual M2 contributions described.
- [ ] AI assistance, human review and performed tests described accurately.
- [ ] Documentation reviewed by a teammate.
- [ ] M2 can explain the request lifecycle and session lifecycle.
- [ ] M2 completes a small requested code change during the evaluation drill.

## Completion

M2 release sign-off requires recorded results on the release candidate,
resolved required dependencies, no open M2 P0/P1 defects, completed
documentation and an evaluation drill.
