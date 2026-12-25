' Reads channels.json away from the screen's thread and hands over only what the
' app uses, with every number already a whole Integer.

sub init()
    m.top.functionName = "load"
end sub

sub load()
    schedule = invalid
    if remoteDataUrl() <> "" then
        schedule = readSchedule(download(remoteDataUrl()))
        if schedule = invalid then print "CouchMayne: remote schedule not usable, using the copy in the app"
    end if
    if schedule = invalid then schedule = readSchedule(ReadAsciiFile("pkg:/data/channels.json"))
    if schedule = invalid then schedule = { epoch: 0, channels: [] }
    m.top.schedule = schedule
end sub

' The body of a 200 answer, or "" for anything else.
function download(url as String) as String
    port = CreateObject("roMessagePort")
    http = CreateObject("roUrlTransfer")
    http.SetMessagePort(port)
    http.SetUrl(url)
    http.SetCertificatesFile("common:/certs/ca-bundle.crt")
    http.EnableEncodings(true)
    if not http.AsyncGetToString() then return ""

    msg = wait(20000, port)
    if type(msg) <> "roUrlEvent" then
        http.AsyncCancel()
        return ""
    end if
    if msg.GetResponseCode() <> 200 then return ""
    return msg.GetString()
end function

' invalid when the text is not a schedule with at least one channel to show.
function readSchedule(json as String) as Dynamic
    if json = "" then return invalid
    doc = ParseJson(json)
    if type(doc) <> "roAssociativeArray" then return invalid
    if type(doc.channels) <> "roArray" then return invalid

    channels = []
    for each source in doc.channels
        channel = readChannel(source)
        if channel <> invalid then channels.Push(channel)
    end for
    if channels.Count() = 0 then return invalid
    return { epoch: wholeNumber(doc.epoch), channels: channels }
end function

function readChannel(source as Dynamic) as Dynamic
    if type(source) <> "roAssociativeArray" then return invalid
    if type(source.items) <> "roArray" then return invalid
    if textOf(source.tier) <> "clean" and not showOffAirTapes() then return invalid

    items = []
    for each entry in source.items
        if type(entry) = "roAssociativeArray" then
            seconds = wholeNumber(entry.durationSec)
            if seconds > 0 then
                items.Push({
                    kind: textOf(entry.kind)
                    title: textOf(entry.title)
                    durationSec: seconds
                    mp4Url: textOf(entry.mp4Url)
                    hlsUrl: textOf(entry.hlsUrl)
                    year: wholeNumber(entry.year)
                })
            end if
        end if
    end for

    channel = { name: textOf(source.name), number: wholeNumber(source.number), items: items }
    if source.epoch <> invalid then channel.epoch = wholeNumber(source.epoch)
    return channel
end function

function textOf(value as Dynamic) as String
    kind = type(value)
    if kind = "roString" or kind = "String" then return value
    return ""
end function

' ParseJson gives Integer, LongInteger, Float or Double depending on the digits.
function wholeNumber(value as Dynamic) as Integer
    kind = LCase(type(value))
    if Instr(1, kind, "int") > 0 then return value
    if Instr(1, kind, "float") > 0 or Instr(1, kind, "double") > 0 then return Int(value)
    return 0
end function
