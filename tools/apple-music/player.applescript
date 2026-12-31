use framework "Foundation"
use scripting additions

on ticks()
    return (current application's NSProcessInfo's processInfo()'s systemUptime()) as real
end ticks

on run argv
    set op to item 1 of argv
    tell application "Music"
        if op is "stop" then
            pause
            if (count argv) > 1 then set mute to (item 2 of argv is "true")
            return
        end if
        if op is "prepare" then
            set wanted to item 2 of argv
            set chosenTrack to first track of library playlist 1 whose persistent ID is wanted
            if (duration of chosenTrack) < ((item 3 of argv as integer) / 1000 + 1) then error "Choose a track with at least one second of headroom after the fragment."
            return mute
        end if
        set wanted to item 2 of argv
        set targetTime to (item 3 of argv as integer) / 1000
        set span to (item 4 of argv as integer) / 1000
        set wasMuted to item 5 of argv is "true"
        set chosenTrack to first track of library playlist 1 whose persistent ID is wanted
        try
            pause
            set mute to true
            if not mute then error "Music could not mute before seeking."
            set sentAt to my ticks()
            play chosenTrack
            repeat
                if player state is playing then
                    if persistent ID of current track is wanted then exit repeat
                end if
                if (my ticks()) - sentAt > 12 then error "Playback did not start."
                delay 0.02
            end repeat
            set startedAt to my ticks()
            set player position to targetTime
            set lastPos to player position
            repeat
                delay 0.015
                set posNow to player position
                if posNow > lastPos and posNow > (targetTime - 0.5) and posNow < (targetTime + 0.5) and player state is playing then exit repeat
                if (my ticks()) - startedAt > 4 then error "Seek or position advancement could not be verified."
                set lastPos to posNow
            end repeat
            if persistent ID of current track is not wanted then error "Track changed."
            set firstPos to player position
            set mute to wasMuted
            set audibleAt to my ticks()
            repeat
                set remaining to span - ((my ticks()) - audibleAt)
                if remaining ≤ 0 then exit repeat
                if remaining > 0.35 then
                    if player state is not playing or persistent ID of current track is not wanted then error "Playback interrupted."
                    delay 0.15
                else
                    delay remaining
                end if
            end repeat
            pause
            set endedAt to my ticks()
            set endPos to player position
            if persistent ID of current track is not wanted or player state is playing then error "Unexpected playback state at pause."
            return {round ((startedAt - sentAt) * 1000), round ((audibleAt - sentAt) * 1000), round ((endPos - firstPos) * 1000), round ((firstPos - targetTime) * 1000), round ((endedAt - audibleAt) * 1000)}
        on error msg number n
            try
                pause
                set mute to wasMuted
            end try
            error msg number n
        end try
    end tell
end run
