# Local Conversation Replay Verification

The Student Conversation page for
`menu-talk-and-order-taking/guest-allergy-order-changes` shows Mock and AI Replay
on loopback hosts in Next.js development mode. Mock is selected on page load.
Choose AI Replay and select an approved WAV of the AI guest. Use the Student
turn control to play the clip during the preview, or select the guest as the
turn starter to play it immediately.

Replay plays audio from a browser object URL and releases it on completion,
interruption, cancellation, exit, or playback failure. The local preview
creates no practice session, assessment, or history entry and makes no
microphone request.

Chromium on port 3002 verified both locales, the route boundary, missing and
undecodable clips, playback completion, interruption, cancellation, and audio
cleanup on exit. The default Mock option created an ordinary local gateway
session and cancelled it. The browser checks used a generated WAV and a
synthetic local account.

Type checking, targeted ESLint, Prettier for the implementation files, and all
seven student-view tests passed. The student-view test file has an existing
formatting difference in an unrelated Learning Catalog assertion.

Provider-generated audio for the scenario remains an input to be supplied by
the developer testing the preview.
