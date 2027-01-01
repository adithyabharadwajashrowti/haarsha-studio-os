# Haarsha chat: changes by build

Builds come from GitHub (Actions > "Chat app (Android)"); the number is the build's run number, shown on the release.

## Next build
- Screen readers (TalkBack): read ticks say Sending, Sent, Delivered, Read or Not sent; starred messages say Starred;
  the voice-note play, cancel-reply and cancel-edit buttons and the hold-to-record microphone have names;
  call buttons are read once, not twice.
- Search in a chat: a search that finds nothing says so ("No messages match …") instead of asking for two letters;
  clearing the box clears the results; a slow earlier search can no longer replace the results of the latest one.

## Build 15 (1 Jan 2027)
- Voice and video calls, 1:1 and group: ringing with the phone's ringtone, Accept / Decline, mute, speaker, camera on/off,
  front/back camera; a call line in the chat ("Voice call · 4:05", "Missed video call") with Join while it is going.
  Needs the studio's LiveKit account (see README, 3b).
- Forward text, photos, documents and voice notes to up to 5 chats, marked "Forwarded".
- Star messages; Starred messages from the star on the Chats screen (private to each person).
- Profile photo (Settings) and group photo (Group info, admins).
- The chat's top bar: call buttons; Drawings, Site checkpoints, Tasks and Search in the ⋮ menu.
- One download per phone type: 41 MB instead of 115 MB.

## Build 12 (1 Jan 2027)
- Back from the invite screen returns to sign-in (it closed the app).
- Every build is opened on a virtual Android phone before it is published.

## Build 5 (1 Jan 2027)
- Firebase built in for notifications (they start once the private key is in Supabase).

## Build 4 (1 Jan 2027)
- First Android build: sign-in, invites, chats, groups, photos, documents, voice notes, replies, reactions, edits,
  delete for everyone, read ticks, typing, last seen, search, mute, block, report, site checkpoints, drawings, approvals.

Until a permanent signing key is set up, uninstall the old app before installing a new build.
