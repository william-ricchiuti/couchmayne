' Portable schedule engine, ported from @couchmayne/schedule (schedule/src/index.ts).
'
' A "channel" is a loop of items with known durations. Every client shares an
' epoch (unix seconds) and computes the current playback position from the
' wall clock, so everyone watching a channel stays synchronized with no
' server-side transcoding.
'
' Everything here is a 32-bit Integer: unix seconds fit until January 2038, and
' DataLoader turns every number in the file into whole seconds first.
' roku/check.mjs runs this file against the TypeScript original, so keep to
' plain statements here.

function nowSeconds() as Integer
    clock = CreateObject("roDateTime")
    return clock.AsSeconds()
end function

function loopLengthSec(channel as Object) as Integer
    total = 0
    for each item in channel.items
        total = total + item.durationSec
    end for
    return total
end function

function loopOffsetSec(epoch as Integer, loopLength as Integer, nowSec as Integer) as Integer
    if loopLength <= 0 then return 0
    return (((nowSec - epoch) MOD loopLength) + loopLength) MOD loopLength
end function

' What is on `channel` at `nowSec`. A channel's own epoch wins over the shared one.
function nowPlaying(channel as Object, docEpoch as Integer, nowSec as Integer) as Object
    items = channel.items
    loopLength = loopLengthSec(channel)

    if loopLength <= 0 then
        idle = { kind: "video", id: "idle", title: channel.name, durationSec: 3600 }
        return { item: idle, itemIndex: 0, offsetSec: 0, remainingSec: 3600, nextItem: invalid }
    end if

    epoch = docEpoch
    if channel.epoch <> invalid then epoch = channel.epoch

    offset = loopOffsetSec(epoch, loopLength, nowSec)
    itemStart = 0
    for i = 0 to items.Count() - 1
        item = items[i]
        itemEnd = itemStart + item.durationSec
        if offset < itemEnd then
            following = items[(i + 1) MOD items.Count()]
            return { item: item, itemIndex: i, offsetSec: offset - itemStart, remainingSec: itemEnd - offset, nextItem: following }
        end if
        itemStart = itemEnd
    end for

    ' Only reachable if an item has a non-positive duration.
    last = items.Count() - 1
    return { item: items[last], itemIndex: last, offsetSec: 0, remainingSec: items[last].durationSec, nextItem: items[0] }
end function
