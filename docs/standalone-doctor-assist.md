# Standalone Doctor Assist

Entry point: `/doctor-asist.html` (requested spelling).

The separate page uses the existing clinic Firebase project and login on the same
origin. It reads patients for the selected clinic date and the clinic display name.
It does not import or run the existing clinic index page or its save/sync code.

The chatbot modules and avatar were copied from the supplied
`WOYZ_COMPLETE_HANDOVER_2026-12-01.zip`, source commit
`a11070e32ffe6addf9cdbb997f12c4293931a9f5`. No source project configuration, keys,
patient data or deployment scripts were imported. The original app is unchanged.
Voice, languages, interview checklist, Pause/Resume and note prompt are retained.
Only the clinic adapter performs persistence. It uses the clinic's existing local
Gemini authorization (`clinicGeminiApiKey.v1`); Home > Authorize Gemini can set it
on a new device. Audio and transcript are sent to Gemini when a user starts an
interview, not when listing patients. Models are retained from the handover:
`gemini-3.8-live` for voice and `gemini-3.6-flash` with the handover's fallback
models for note generation. No runtime API key is distributed in these files.

## Preservation guarantees of this write path

- No writes to patient documents, settings or existing notes; no deletion API.
- Only one new `medicalRecords/assistant_doctor-assist-<random UUID>` per session.
- A Firestore transaction reads the selected patient and destination note.
- The only commit write carries `currentDocument: {exists: false}`. The server
  rejects an existing document; this is not an upsert.
- Exact same-record retries return success without any write. Collisions with
  different contents fail closed. New conversations have new UUIDs.
- The selected appointment and UHID are frozen before the chatbot opens. Patient
  data is checked again in the transaction; changed identity/details abort save.
- Auth identity is checked before saving and after asynchronous reads.
- No Firestore rules, existing HTML pages, legacy assistant backend, or historical
  records are changed. Existing clinic permissions still apply; these guards are
  scoped to the new page, not a replacement for project-wide security rules.

This note is marked `source: assistant`, `recordKind: assistant` and
`reviewStatus: unreviewed`, so the existing medical-record sidebar displays it as
an Assistant Note. Model-reported name/age remain patient-reported text and never
modify the registered patient identity.

## Failure handling and verification

Stop retains a failed generated note/capture in memory and exposes Retry save.
Keep the conversation page open until it confirms saving. Reloading or force
closing the page can lose an unsaved capture; this version does not persist raw
patient audio on the device. Failed saves never replace an existing record.
No production patient-data backup/export or migration is performed by deployment.

Tests use synthetic data only. Live microphone/Gemini behavior requires an
authorized key and a supervised non-patient trial. No test should dictate into
an actual patient's chart or alter/delete an existing clinical record.

References: [Firestore conditional writes](https://firebase.google.com/docs/firestore/reference/rest/v1/Precondition)
and [transactions](https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/commit).
