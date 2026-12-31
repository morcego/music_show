# Music.app playback experiment

Run from the repository root on macOS with Node 24.14.0. No npm install is
needed for these commands. Allow the terminal to control Music when prompted.
If denied, check System Settings → Privacy & Security → Automation.
Use a comfortable output volume and avoid using Music manually during testing.

```sh
npm run music:list
npm run music:tracks -- "Chapati"
npm run music:play -- "<persistentId>" 30 5
npm run music:stop
npm run music:test -- "<persistentId>"
```

Replace the placeholder with a 16-digit hexadecimal library ID. The test
uses 30 seconds as the offset for each of 1, 3, 5 and 15 seconds. Choose a
track at least 46 seconds long (one second of headroom for pausing). Keep terminal output private.

Playlist names must be unique. Accessible file locations sort first.
Unknown means no local file could be verified. Music's downloaded property
is for artwork. Cloud status does not establish local availability. Subscription
tracks depend on Music being able to play and seek them in the signed-in library.

Music controls the system playback session for this app. The commands take
over its current queue and pause it, without restoring the previous song.
They never activate Music explicitly or edit track start/finish properties.
Native playback can update listening history. Music has no atomic play-at-offset
command. The script mutes Music, plays, seeks, waits for advancing position
near the target and restores the original mute setting. A muted player stays
muted. This cannot guarantee silence on every output route.

## Reading the results

All values are milliseconds. Startup measures from sending play to observing
the requested ID playing. Ready includes seeking and mute restoration.
Elapsed uses monotonic time from mute restoration to pause acknowledgement.
Actual is the change in Music's reported position from just before restoring
mute to after pause. Deviation is actual minus requested. Seek error is that
first position minus the offset, including the time spent verifying movement.
Neither track position nor elapsed time measures sound at the HDMI speakers.
Buffering, position rounding and Apple event latency can affect results.

One CLI process owns playback via a socket in the user's temporary directory.
A second play/test is rejected. Stop cancels the entire test sequence.
Interrupts and errors attempt to pause and restore mute. A force kill, a hung
Music process or revoked permission can prevent cleanup. In that case pause
and check mute in Music manually. Use the same user and temporary directory
for all commands. No timer is scheduled in Music.

## Proposed game integration, pending approval

Keep local files as the default. Enable native playback only on a configured
Mac server, using a private question-to-library-ID mapping. Resolve IDs only
on the server. Never include them in TV or guest state. Keep the existing
TV Web Audio cue for local files and effects. Report native readiness separately
from browser audio readiness. Warn the host on failure and offer a configured
local fallback after confirming the native player has stopped.

- Round 2, Гей, секундочку! — Keep the existing phone buttons, validated
  clip command, g.clip and price() rules. After validation, route the configured
  offset and 1/3/5-second duration to one server player or the existing TV cue.
- Round 3, А можна людською мовою? — Trigger once on entry to REVEALED for
  the question instance, including both judge and reveal paths. Use a configured
  offset and duration (default 15 seconds). Add a host-only replay action valid
  in REVEALED and reuse stop. Avoid restarting on broadcast, reconnect or reload.

Serialize playback changes. Invalidate pending work on stop, next question,
pause, reset, game switch, disconnect or shutdown. Suppress conflicting timer
audio and coordinate verdict sounds. Keep effects and scoring independent.

## Whole-library matching

No playlist, developer membership, MusicKit token or offline download is
required. Music must expose the songs in its signed-in library. Catalog-only
search results are outside this tool's scope.

```sh
npm run music:search -- "Aqua" "Barbie Girl"
npm run music:match
npm run music:test -- --stream
node --test tools/apple-music/*.test.mjs
```

Search uses normalized substrings. Pass "" in either field to search only
the other. Match scans every JSON array in packs/ for song rounds 2, 3, 4,
5 and 8. It uses artist and answer, preferring originalTitle when present
and taking the artist from text for round 8 if needed. Matching first checks
both normalized fields, then tries known artist aliases, artist-specific
title translations and trailing radio edit or remaster labels. Live and
remix labels remain significant. Different versions and credits may need
manual review. No question pack is edited.

The private .cache/apple-music/report.json lists results by file and
one-based question number. Counts include repeated songs across packs.
Incomplete means missing input fields. Library-empty means Music exposed
no tracks, so availability could not be determined. On a nonempty scan,
ids.json caches matched IDs by normalized artist and title. Subsequent
runs revalidate IDs against current metadata. A reported file location
gets priority, followed by a previously matched ID among equal candidates.
Unresolved duplicates are marked ambiguous. An empty scan preserves the cache.
The bulk file-location check is best effort and does not verify file access.

The stream test selects the first qualifying subscription song at least
46 seconds long with a URL track or missing file location. It uses the same
four durations as the ID test. Music controls buffering and may use cached
data. The CLI cannot verify network activity. If Music does not expose
these properties, test a known library song by ID instead.
