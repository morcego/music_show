# Codex task • Чапаті MusicFest ’27

Build, run and verify the actual LAN party game in this workspace. The host is Alexander, one of eight adults. Seven guests have phones. No children's mode. All user-facing copy, errors, setup instructions and your completion report must be Ukrainian. Keep code identifiers English. Inspect the repo first, preserve unrelated work. If empty apart from this brief and design, scaffold here. Give a short plan then implement through testing without waiting for approval of each phase. Work locally. Do not deploy.

## Inspect the visual contract first

Open design/Chapati.png and design/screens/rehearsal.png with image viewing tools. Run design/Chapati.html and design/Rehearsal.html in a browser. Inspect both modes, click Я знаю → Ні → Хід Макса → Так, draw, vote and view standings. Inspect the numbered solo and team PNGs in design/screens if interactive preview is unavailable. Leave design/ unchanged.

The mockups place three views side by side for review only. Each real device must get ONE responsive full-screen surface. Remove preview tabs, labels, explanations and fake state. Never ship the reference files as public assets. Keep the approved Retro Disco palette, vinyl grooves, star, waveform, warm-white type, compact scoreboard, personal colors and oversized lime buzzer. Use local Unbounded 800 and Manrope 700 with Ukrainian glyphs and font licenses (embedded in prototype CSS). Tokens: background #101015, surfaces #1c1c25, lime #d8fd63, pink #ff789b, violet #501baa. Extract reusable elements. No screenshots as UI. Use restrained motion and reduced-motion support. Extend the same design for unpictured states.

## Delivery order

1. Playable vertical slice first. Lobby, role separation, live single question, buzzer race, scoring, reconnect, both modes, seven real protocol bots and rehearsal controls. Run tests before expanding.
2. Finish all rounds, media, content validation, drawing, votes, final, saves and editor.
3. Finish show effects, soundboard, awards, visual regression checks and Mac setup. Do not stop at scaffolding, a dashboard, mocked APIs or a plan.

## Runtime

Mac mini on home Wi-Fi, HDMI to 16:9 TV. iPhone Safari for host and guests, also Android Chrome. React + TypeScript + Vite, Node.js LTS with pinned supported version, Socket.IO, SQLite, Canvas, Web Audio / HTMLAudio, Motion where useful. Commit lockfile. One production server serves built frontend, API, sockets and local media on configurable port 2027. No Docker or cloud account. Internet needed only to install dependencies. Include npm scripts dev, build, start, test, test:e2e and a double-clickable macOS Start.command that resolves its own directory, checks dependencies, builds if needed and prints clear recovery instructions. No automatic system configuration changes.

- /setup on loopback only. Select the correct private LAN address if multiple interfaces exist. Show separate private host pairing QR and public join URL. Host pairing must be accessible before showing the TV screen. Use one-time random capability exchanged for a scoped reconnectable host session. Do not put credentials in logs or public QR. Restrict host actions on server. Document trusted LAN boundary.
- /tv full bleed, no scrolling at 1920×1080 and 1280×720. One click enables audio and optionally fullscreen. Lobby with large scannable player QR, fallback URL and roster. Active question, clock, first responder, score strip, reveal, transitions, standings and podium. Show TV/audio readiness on host.
- /host portrait, safe areas, primary controls in thumb reach. Answer key, open/lock, play clips, pause/replay, adjudicate, undo, adjust scores, navigate/skip/reorder rounds, timer, reveal, pause, reconnect status and finish early. Confirm destructive reset. No accidental action on double tap.
- /play public QR destination. Join with nickname, color and avatar. Persistent opaque reconnect token. Large button, pending/accepted/locked/blocked feedback, personal score, role-specific prompts. Haptics optional. Support 360×740 and 390×844, touch targets ≥44px. Do not depend on HTTPS-only APIs over LAN HTTP.

## Rules and networking

Independent settings: scoring (solo or teams) and session (live or rehearsal). Default solo. Every guest keeps a phone. Host can shuffle, rename and adjust two teams of 3 and 4 before play. First eligible member speaks for team. Maintain separate score ledgers if switching at a round boundary. For temporary team rounds in solo, copy the same earned points to each member once. Explain mode changes before confirmation.

Use one authoritative state machine. Example phases LOBBY → READY → OPEN → BUZZED → REVEALED → STANDINGS → FINISHED with DRAW, VOTE and WAGER branches. Pause preserves remaining server time. Use typed validated events with sessionId, questionInstanceId, commandId and revision. Separate role-specific snapshots. Suggested commands join, resume, buzz, host:open, host:judge, host:reveal, host:advance, draw:stroke, vote, wager, demo:control. Acknowledge actions and send authoritative snapshots after reconnect. Validate sizes, permissions and eligibility. Reject stale, duplicate and cross-session actions. Never send answers, identifying filenames, hidden prompts, individual votes or unrevealed bets to unauthorized clients, including in frontend bundles. Use opaque media IDs.

First valid buzz received by server wins atomically. Stop clip and freeze clock. Correct awards once and reveals. Wrong blocks that player or entire team for that question, reopens for remaining eligible contestants. Exhausted pool closes and offers reveal. Host can release an accidental lock. Persist score events, participants, deadlines, drawing and session progress transactionally. Undo via compensating events. Recover paused after restart without replaying audio. Ties share rank. Never hard-code sample names, points or correct outcomes in live mode.

## Rehearsal with seven bots • mandatory

From setup or host choose Репетиція → solo or teams → 7 bots. One person must be able to rehearse start to finish using the real TV and iPhone. Label all views РЕПЕТИЦІЯ. Use separate session ID, saves, statistics and roster. Never insert bots into live play. Reset rehearsal independently. Exit to live lobby or resume previous live session unchanged.

Use seven independent Socket.IO clients with ordinary player permissions and the same events, validation, timer rules and reconnect path as phones. Seeded local scheduler, varied reaction delays and occasional wrong attempts. No AI service. Bots submit guesses or simulated verbal attempts for host adjudication. Keep answer keys out of bot clients. Support manual host rehearsal and optional full autoplay via a separate rehearsal-only host controller. Pause, step, ×1/×2, repeat, simultaneous buzz, forced mistake, drop/reconnect any bot, take over as a player and restore bot. Pause cancels queued actions, reset tears down sockets and timers. Never let a scheduled bot action affect a new question. Simulate strokes, eligible votes, bets and timeouts. In rehearsal, substitute a clearly marked silent timed cue for missing audio. Demo must finish with zero audio files. Rehearsal.html illustrates controls for a single question only, extend to the entire show.

## Editable show

Default capacities below are content targets. Supply a short playable Ukrainian demo pack covering all seven rounds, plus a separate editable party template with these slot counts. Empty slots are explicitly incomplete and skipped. No invented artist facts. Include sources for trivia. Support text, multiple choice, buzzer, images, audio, drawing, performance and wager tasks via validated data. Allow host-only local editor, draft, duplicate, reorder, preview, JSON import/export, local media mapping and readiness report. Keep live session pinned to its pack version.

1. Музичні факти ×8. Four options, one submission per contestant. Team mode uses captain for simultaneous choices. +1 correct.
2. Гей, секундочку! ×12. Host triggers 1/3/5 seconds from configured offset on TV only. Default +1 as shown, optional 3/2/1 decreasing points. Stop previous playback on change. Handle missing or too-short files gracefully.
3. Ду ю спів інгліш ×10. Original humorous Ukrainian or Bulgarian descriptions of song titles, reveal title and artist. +1.
4. Пісня змінила громадянство ×10. Host-provided alternate genre clips. +1 each for title, artist and genre. No fetching, recreating or bundling commercial tracks or lyrics. Only local user-supplied media or original, appropriately licensed assets.
5. Намалюю тобі зорі ×7. Rotate artist. Private prompt to artist and host only. Normalized strokes mirrored live to TV, clear/undo, restore after reconnect. 60 seconds. Solo +1 each to artist and correct guesser. Teams guess their own artist, +1 once to team. Artist cannot buzz.
6. Фрістайло ×7. Invent titles such as «Тато просто приліг» or «Не чіпай, це на Новий рік». Perform in costume genre. Eligible non-performers vote anonymously 1–5, one per phone, no self/team votes, display count then mean rounded to one decimal. No votes means no award. Award mean once. Team performances rotate evenly, allow ending after equal turns.
7. Ва-банк ×1. Secret nonnegative bets capped at available positive score, one captain per team, lock before showing question. Private answers, manual judging and simultaneous settlement ± stake. Missing wager defaults to zero. Missing answer forfeits committed stake. Reveal and celebrate.

Optional rules off by default: one ×2 joker per scoring entity declared before a standard question, private appeal flag for host. Include quick local soundboard for applause, laughter, drumroll, crickets and failure when files available. End with podium, confetti and data-derived playful nominations for fastest correct guess, most misses, best performer and fewest attempts. Keep jokes editable.

## Required verification

- Unit test scoring, team lockout, double-submit, stale input, role filtering, bets, votes, ties, restore, undo and bot cleanup. Integration test concurrent buzzes from seven sockets, one winner, no duplicate awards, blocked players unable to steal a retry.
- Playwright with isolated host, TV and seven player contexts. Test both modes, all rounds, Safari-like phone viewports, real disconnect/resume, private payloads, drawing, restart and missing media. Exercise seeded rehearsal from lobby to podium in both modes and prove live session unaffected. Test audio clipping with a local non-musical test fixture. Verify production app works without external network access.
- Capture actual TV and phone screenshots, compare with design references and fix clipping, text contrast and layout drift. No visible mockup wrapper. Include reproducible test commands and results. Distinguish emulator tests from hardware tests.
- Deliver README.md in Ukrainian with clean install, start, stop, LAN setup, audio unlock, adding content, troubleshooting, rehearsal and live-night checklist. Summarize implemented features, exact commands, remaining content gaps and any unverified hardware. Never claim unrun tests passed.
