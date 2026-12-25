' The two settings of the Roku app.

' Address of a deployed channels.json, for example
' "https://your-site.example/data/channels.json". Empty: use the copy inside
' the app. If the address can't be read, the copy inside the app is used too.
function remoteDataUrl() as String
    return ""
end function

' Off-air tapes (channels with tier "grey") are home recordings whose rights are
' unclear. false: leave those channels out. Keep it false in any build you give
' to other people.
function showOffAirTapes() as Boolean
    return false
end function
