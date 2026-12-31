use framework "Foundation"
use scripting additions

-- Read columns in bulk to avoid several Apple events per song.
on run
    tell application "Music"
        set lib to library playlist 1
        if (count tracks of lib) is 0 then return "{\"ids\":[],\"titles\":[],\"artists\":[],\"lengths\":[],\"local\":[]}"
        set ids to persistent ID of every track of lib
        set titles to name of every track of lib
        set singers to artist of every track of lib
        set lengths to duration of every track of lib
        set localIDs to {}
        try
            set localIDs to persistent ID of (every file track of lib whose location is not missing value)
        end try
        if ids is not equal to (get persistent ID of every track of lib) then error "Library changed during scan. Retry."
    end tell
    set columns to {|ids|:ids, |titles|:titles, |artists|:singers, |lengths|:lengths, |local|:localIDs}
    set dataOut to current application's NSJSONSerialization's dataWithJSONObject:columns options:0 |error|:(missing value)
    return (current application's NSString's alloc()'s initWithData:dataOut encoding:4) as text
end run
