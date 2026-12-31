use framework "Foundation"
use scripting additions

on run argv
    set rows to current application's NSMutableArray's array()
    tell application "Music"
        if item 1 of argv is "list" then
            repeat with p in (get user playlists)
                rows's addObject:({|name|:name of p, |id|:persistent ID of p})
            end repeat
        else
            set wanted to item 2 of argv
            set matchesFound to (get user playlists whose name is wanted)
            if (count matchesFound) is 0 then error "Playlist not found."
            if (count matchesFound) is not 1 then error "Ambiguous playlist name."
            repeat with t in (get tracks of item 1 of matchesFound)
                set localState to "unknown"
                try
                    set f to location of t as alias
                    if f is not missing value then set localState to "local file"
                end try
                set singer to artist of t
                if singer is missing value then set singer to ""
                rows's addObject:({|id|:persistent ID of t, |title|:name of t, |artist|:singer, |seconds|:duration of t, |download|:localState})
            end repeat
        end if
    end tell
    set dataOut to current application's NSJSONSerialization's dataWithJSONObject:rows options:0 |error|:(missing value)
    return (current application's NSString's alloc()'s initWithData:dataOut encoding:4) as text
end run
