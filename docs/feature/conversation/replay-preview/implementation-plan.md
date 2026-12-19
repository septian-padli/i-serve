# Local Conversation Replay

Add a Mock and AI Replay selector to the Student Conversation page for
`menu-talk-and-order-taking/guest-allergy-order-changes` on loopback hosts
while Next.js is running in development mode.

Mock opens the existing gateway session. AI Replay uses the same practice
screen and plays a user-supplied WAV of the AI guest. Replay uses browser memory
for the file and creates no practice session, assessment, or history entry.

Verify the bilingual selector, playback, interruption, completion, cancellation,
and cleanup on navigation. Check that Replay makes no session requests and
requests no microphone access.
