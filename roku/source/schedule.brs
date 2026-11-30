' Portable schedule engine, ported from @couchmayne/schedule (schedule/src/index.ts).
'
' A "channel" is a loop of items with known durations. Every client shares an
' epoch (unix seconds) and computes the current playback position from the
' wall clock, so everyone watching a channel stays synchronized with no
' server-side transcoding.

function nowSeconds() as LongInteger
    dt = CreateObject("roDateTime")
    return dt.AsSeconds()
end function

function loopLengthSec(channel as Object) as LongInteger
    total = 0
    items = channel.items
    if items = invalid then return 0
    for i = 0 to items.Count() - 1
        total = total + items[i].durationSec
    end for
    return total
end function

function loopOffsetSec(epoch as LongInteger, loop as LongInteger, nowSec as LongInteger) as LongInteger
    if loop <= 0 then return 0
    delta = nowSec - epoch
    offset = delta MOD loop
    if offset < 0 then offset = offset + loop
    return offset
end function

function nowPlaying(channel as Object, epoch as LongInteger, nowSec as LongInteger) as Object
    result = {}
    result.item = invalid
    result.itemIndex = 0
    result.offsetSec = 0
    result.next = invalid

    items = channel.items
    if items = invalid or items.Count() = 0 then return result

    loop = loopLengthSec(channel)
    if loop <= 0 then return result

    offset = loopOffsetSec(epoch, loop, nowSec)
    acc = 0
    for i = 0 to items.Count() - 1
        item = items[i]
        start = acc
        finish = acc + item.durationSec
        if offset < finish then
            result.item = item
            result.itemIndex = i
            result.offsetSec = offset - start
            if i + 1 < items.Count() then
                result.next = items[i + 1]
            else
                result.next = items[0]
            end if
            return result
        end if
        acc = finish
    end for

    result.item = items[items.Count() - 1]
    result.itemIndex = items.Count() - 1
    result.offsetSec = 0
    result.next = items[0]
    return result
end function
