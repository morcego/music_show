-- Only consider subscription songs. Never request a download.
on run
    tell application "Music"
        set lib to library playlist 1
        if (count tracks of lib) is 0 then return ""
        set candidates to (get tracks of lib whose media kind is song and cloud status is subscription and duration ≥ 46)
        repeat with t in candidates
            try
                if (class of t is URL track) or (location of t is missing value) then return persistent ID of t
            on error msg number n
                if n is -1743 or n is -1744 or n is -1712 then error msg number n
                -- An unreadable location is inconclusive, so skip this candidate.
            end try
        end repeat
    end tell
    return ""
end run
