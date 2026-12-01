# Patient Assist

Staff use **Patient Assist** beside Edit to create and copy a fresh private link.
Send it only to the intended patient. A link grants access without a separate
login or OTP: anyone with that link can see its patient demographics and submit
the interview. Treat it as confidential; do not share it in group chats.

Each link expires after 30 days and accepts one completed interview. Generate
another link for each pre-consultation or follow-up interview. Issuing a new link
does not modify a patient, invalidate earlier links, or replace any note.

Patients confirm the displayed identity and recording consent before Start.
Malayalam is selected by default. The original Doctor Assist voice capture and
checklist are reused, with a remote-interview instruction override. Start obtains
a single-use, short-lived Gemini credential constrained to the server's model
and interview configuration. The long-lived Gemini secret is never sent to the
patient or included in the page/link. Stop records the pending audio in this
browser's IndexedDB, then sends it to the backend to generate and save a note.
Successful saving removes that local pending copy. A failed submission can be
retried, including after reloading on the same browser. Browser storage can be
unavailable or evicted; keep the page open until success is confirmed. Audio
still being recorded has not yet been stored as a recoverable draft.

## Data boundaries

- New backend: `patientAssist`, clinic project `clinic-app-cccc0` only.
- New collection: `patientAssistLinks`, keyed by SHA-256 of a random 256-bit token.
  No raw link token is stored in Firestore. No anonymous Firebase account is used.
- Patient details are read from an existing `patients` document at issue time.
- Finish reads the bound patient again and verifies the UHID has not changed.
- Only `transaction.create` is used for `medicalRecords/patient_assist_<link hash>`.
  A collision is an error, never a set/merge/update fallback. Transactions update
  only the new `patientAssistLinks` document, not patients or existing notes.
- Link completion and note creation happen in the same transaction. Retries after
  an uncertain response return success without a second write or second note.
- A recording digest is locked before generation. Concurrent or different
  submissions cannot replace the pending recording. Model-generation leases
  expire after 10 minutes so interrupted processing can be retried.
- The backend accepts audio/transcript, never a client-provided patient ID or note.
- Each link permits up to six voice-connection attempts to bound credential abuse.
- Link access cannot list/read existing clinical notes. Completed links show only
  a success state, not demographics or the saved note.
- No changes to Firestore rules, no medical-record migration, no patient backfill,
  no deletions and no production test-patient writes are involved in deployment.

## EMR

New entries are `source: assistant`, `recordKind: patient-assist`, labeled
**Patient Assist Note**, with submission time and `reviewStatus: unreviewed`.
They remain separate from Doctor Assist notes and are hidden from All entries.
Select the desired entry in the sidebar and use **Print Visit Note**. The printout
uses the EMR demographics, bold section headings and no handwritten clinic footer.
Existing Doctor Assist Staff printing still selects only Doctor Assist entries.

## Deployment and verification

`sync-patient-shared.mjs` copies the clinical prompt/formatter and remote voice
configuration into the Functions deployment package. It runs before deploy.

Deploy only the new function:

```sh
firebase deploy --only functions:doctor-assistant:patientAssist --project clinic-app-cccc0
```

Do not deploy Firestore rules or delete old functions for this feature.

Tests: `npm test` in `assistant-functions` and `doctor-assist-module`; browser
regressions in `patient-assist-module/browser-test.cjs` and
`doctor-assist-module/tests/clinic-browser.cjs`. All database tests use synthetic
records and assert original patient and note values remain unchanged.

## WhatsApp Sharing

Staff now copies a compact `https://neuroclinic.woyz.in/p.html#...` link. The
43-character base64url fragment represents exactly the same 256-bit credential
as the original 64-character hex fragment; it does not reduce randomness or
change the backend identity, expiry, save protection, or draft recovery.
The short entry page expands it locally and opens the original patient page.
Previously issued long links remain valid. No patient or link documents are
migrated or updated by this formatting change.

Both pages publish static Open Graph metadata and a generic clinic image.
No demographics or clinical content appear in that metadata. Fragments are
not sent in HTTP page requests, so preview fetching cannot use the credential
or complete an interview. WhatsApp ultimately controls preview display and caching.
