' The TV: a channel guide over a full-screen picture. What is on always comes
' from the clock (schedule.brs); nothing here keeps its own playlist.

sub init()
    m.video = m.top.FindNode("video")
    m.card = m.top.FindNode("card")
    m.cardBody = m.top.FindNode("cardBody")
    m.cardTitle = m.top.FindNode("cardTitle")
    m.cardNote = m.top.FindNode("cardNote")
    m.tuning = m.top.FindNode("tuning")
    m.info = m.top.FindNode("info")
    m.infoText = m.top.FindNode("infoText")
    m.infoChannel = m.top.FindNode("infoChannel")
    m.infoTitle = m.top.FindNode("infoTitle")
    m.infoTime = m.top.FindNode("infoTime")
    m.infoNext = m.top.FindNode("infoNext")
    m.guide = m.top.FindNode("guide")
    m.channelList = m.top.FindNode("channelList")
    m.loader = m.top.FindNode("loader")
    m.tuneTimer = m.top.FindNode("tuneTimer")
    m.programTimer = m.top.FindNode("programTimer")
    m.retryTimer = m.top.FindNode("retryTimer")
    m.stallTimer = m.top.FindNode("stallTimer")
    m.hideTimer = m.top.FindNode("hideTimer")
    m.bannerTimer = m.top.FindNode("bannerTimer")

    ' Plain black behind a picture that is still loading; Roku only uses the
    ' scene's colour (black by default) once its background image is emptied.
    m.top.backgroundURI = ""

    m.channels = []
    m.epoch = 0
    m.tuned = -1 ' channel on the screen
    m.picked = -1 ' channel the viewer is on; tuned a moment later
    m.mode = "off" ' off, tuning, playing, card or trouble
    m.programEnds = 0
    m.playingSince = 0
    m.retries = 0
    m.guideShown = true

    m.channelList.ObserveField("itemFocused", "onChannelFocused")
    m.channelList.ObserveField("itemSelected", "onChannelSelected")
    m.video.ObserveField("state", "onVideoState")
    m.tuneTimer.ObserveField("fire", "onTuneTimer")
    m.programTimer.ObserveField("fire", "onProgramTimer")
    m.retryTimer.ObserveField("fire", "onRetryTimer")
    m.stallTimer.ObserveField("fire", "onStallTimer")
    m.hideTimer.ObserveField("fire", "onHideTimer")
    m.bannerTimer.ObserveField("fire", "onBannerTimer")

    placeText()
    showCard("PLEASE STAND BY", "Loading channels...")
    m.loader.ObserveField("schedule", "onSchedule")
    m.loader.control = "RUN"
end sub

sub onSchedule()
    schedule = m.loader.schedule
    if schedule = invalid then return
    m.epoch = schedule.epoch
    m.channels = schedule.channels
    if m.channels.Count() = 0 then
        showCard("NO SIGNAL", "This copy of the app has no channels in it.")
        return
    end if

    content = CreateObject("roSGNode", "ContentNode")
    for each channel in m.channels
        row = content.CreateChild("ContentNode")
        row.title = channelLabel(channel)
    end for
    m.channelList.content = content
    tune(0)
    showGuide()
end sub

' --- Tuning -----------------------------------------------------------------

' The viewer moved to a channel: say what's on at once, tune when they settle.
sub pick(index as Integer)
    if index < 0 or index >= m.channels.Count() then return
    m.picked = index
    describe(index)
    if index = m.tuned then
        m.tuneTimer.control = "stop"
    else
        restart(m.tuneTimer)
    end if
end sub

sub onTuneTimer()
    if m.picked <> m.tuned then tune(m.picked)
end sub

sub tune(index as Integer)
    m.tuneTimer.control = "stop"
    m.tuned = index
    m.picked = index
    m.retries = 0
    airNow()
end sub

' Put on whatever the tuned channel's schedule says is on right now.
sub airNow()
    m.retryTimer.control = "stop"
    now = nowSeconds()
    onAir = nowPlaying(m.channels[m.tuned], m.epoch, now)
    m.programEnds = now + onAir.remainingSec
    armProgramTimer()
    describe(m.picked)

    if streamUrl(onAir.item) = "" then
        stopVideo()
        m.mode = "card"
        showCard(onAir.item.title, upNextText())
    else
        startVideo(onAir.item, onAir.offsetSec)
    end if
end sub

sub startVideo(item as Object, offsetSec as Integer)
    stopVideo()
    content = CreateObject("roSGNode", "ContentNode")
    content.url = streamUrl(item)
    content.title = item.title
    content.streamFormat = "mp4"
    if item.mp4Url = "" then content.streamFormat = "hls"
    content.playStart = offsetSec
    content.httpCertificatesFile = "common:/certs/ca-bundle.crt"

    ' On a retry the card stays until there is a picture again.
    if m.retries = 0 then m.card.visible = false
    m.mode = "tuning"
    m.tuning.visible = true
    m.playingSince = 0
    m.video.content = content
    m.video.visible = true
    m.video.control = "play"
    restart(m.stallTimer)
end sub

' Setting the mode first makes onVideoState ignore what stopping reports.
sub stopVideo()
    m.mode = "off"
    m.stallTimer.control = "stop"
    m.tuning.visible = false
    m.video.control = "stop"
    m.video.visible = false
end sub

function streamUrl(item as Object) as String
    if item.kind = "break" then return ""
    if item.mp4Url <> invalid and item.mp4Url <> "" then return item.mp4Url
    if item.hlsUrl <> invalid then return item.hlsUrl
    return ""
end function

sub onVideoState()
    if m.mode <> "tuning" and m.mode <> "playing" then return
    state = m.video.state
    if state = "playing" then
        m.mode = "playing"
        m.stallTimer.control = "stop"
        m.playingSince = nowSeconds()
        m.tuning.visible = false
        m.card.visible = false
        if m.guideShown then restart(m.hideTimer)
    else if state = "buffering" then
        m.tuning.visible = true
        restart(m.stallTimer)
    else if state = "error" then
        print "CouchMayne: video error "; m.video.errorCode; " "; m.video.errorMsg
        trouble()
    else if state = "finished" then
        if m.programEnds - nowSeconds() > 120 then
            ' Far too early to be the end: the stream was cut off.
            trouble()
        else
            ' The file is a little shorter than its listing says.
            stopVideo()
            m.mode = "card"
            showCard("PLEASE STAND BY", upNextText())
        end if
    end if
end sub

sub onStallTimer()
    if m.mode = "tuning" or m.mode = "playing" then trouble()
end sub

' Three more tries, then the card stays until the next program.
sub trouble()
    if m.playingSince > 0 and nowSeconds() - m.playingSince > 60 then m.retries = 0
    stopVideo()
    m.mode = "trouble"
    showCard("TECHNICAL DIFFICULTIES", "Please stand by." + Chr(10) + upNextText())
    if m.retries < 3 then
        m.retries = m.retries + 1
        m.retryTimer.duration = 5 * m.retries
        restart(m.retryTimer)
    end if
end sub

sub onRetryTimer()
    if m.mode = "trouble" then airNow()
end sub

' The timer only wakes us up; the clock decides whether the program is over.
sub armProgramTimer()
    seconds = m.programEnds - nowSeconds()
    if seconds < 1 then seconds = 1
    if seconds > 3600 then seconds = 3600
    m.programTimer.control = "stop"
    m.programTimer.duration = seconds
    m.programTimer.control = "start"
end sub

sub onProgramTimer()
    if m.tuned < 0 then return
    if nowSeconds() < m.programEnds then
        armProgramTimer()
    else
        m.retries = 0
        airNow()
    end if
end sub

' --- Guide, banner and card -------------------------------------------------

sub showGuide()
    m.guideShown = true
    m.bannerTimer.control = "stop"
    m.guide.visible = true
    m.info.visible = true
    placeText()
    m.channelList.jumpToItem = m.picked
    m.channelList.SetFocus(true)
    restart(m.hideTimer)
end sub

' The list takes Up and Down while it has the focus, so the scene takes it back.
sub hideGuide()
    m.guideShown = false
    m.hideTimer.control = "stop"
    m.guide.visible = false
    m.info.visible = false
    placeText()
    m.top.SetFocus(true)
end sub

sub onHideTimer()
    if not m.guideShown then return
    if m.mode = "playing" or m.mode = "card" then
        hideGuide()
    else
        restart(m.hideTimer)
    end if
end sub

sub showBanner()
    m.info.visible = true
    restart(m.bannerTimer)
end sub

sub onBannerTimer()
    if not m.guideShown then m.info.visible = false
end sub

sub showCard(title as String, note as String)
    m.cardTitle.text = title
    m.cardNote.text = note
    m.card.visible = true
end sub

' Beside the guide while it is open, using the whole screen when it is not.
sub placeText()
    textLeft = 96
    m.cardBody.translation = [380, 0]
    if m.guideShown then
        textLeft = 700
        m.cardBody.translation = [664, 0]
    end if
    m.infoText.translation = [textLeft, 0]
    for each label in [m.infoChannel, m.infoTitle, m.infoTime, m.infoNext]
        label.width = 1824 - textLeft
    end for
end sub

sub describe(index as Integer)
    channel = m.channels[index]
    now = nowSeconds()
    onAir = nowPlaying(channel, m.epoch, now)
    title = onAir.item.title
    if onAir.item.year <> invalid and onAir.item.year > 0 then title = title + " (" + onAir.item.year.ToStr() + ")"
    ends = now + onAir.remainingSec

    m.infoChannel.text = "CH " + channelLabel(channel)
    m.infoTitle.text = title
    m.infoTime.text = clockText(now - onAir.offsetSec) + " - " + clockText(ends)
    m.infoNext.text = nextText(onAir, ends)
end sub

function upNextText() as String
    now = nowSeconds()
    onAir = nowPlaying(m.channels[m.tuned], m.epoch, now)
    return nextText(onAir, now + onAir.remainingSec)
end function

function nextText(onAir as Object, startSec as Integer) as String
    if onAir.nextItem = invalid then return ""
    return "NEXT " + clockText(startSec) + "  " + onAir.nextItem.title
end function

function channelLabel(channel as Object) as String
    return channel.number.ToStr() + "  " + channel.name
end function

' Unix seconds as the TV's local time, "9:05 PM".
function clockText(unixSec as Integer) as String
    clock = CreateObject("roDateTime")
    clock.FromSeconds(unixSec)
    clock.ToLocalTime()
    hours = clock.GetHours()
    half = " AM"
    if hours >= 12 then half = " PM"
    hours = hours MOD 12
    if hours = 0 then hours = 12
    minutes = clock.GetMinutes().ToStr()
    if minutes.Len() < 2 then minutes = "0" + minutes
    return hours.ToStr() + ":" + minutes + half
end function

sub restart(timer as Object)
    timer.control = "stop"
    timer.control = "start"
end sub

' --- Remote -----------------------------------------------------------------

sub onChannelFocused()
    if not m.guideShown then return
    restart(m.hideTimer)
    pick(m.channelList.itemFocused)
end sub

' OK in the guide: watch this one. The one already on keeps playing, unless it
' is the one having trouble.
sub onChannelSelected()
    if not m.guideShown then return
    index = m.channelList.itemSelected
    if index < 0 or index >= m.channels.Count() then return
    if index <> m.tuned or m.mode = "trouble" then tune(index)
    hideGuide()
    showBanner()
end sub

' Up goes up the channel numbers, like CH+ on a cable box.
sub surf(steps as Integer)
    total = m.channels.Count()
    pick((m.picked + steps + total) MOD total)
    showBanner()
end sub

' Only keys nothing else used get here: with the guide open the list keeps Up,
' Down and OK. Back is left alone then, which closes the app.
function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if m.guideShown or m.channels.Count() = 0 then return false

    if key = "OK" or key = "back" then
        showGuide()
    else if key = "up" or key = "channelup" then
        surf(1)
    else if key = "down" or key = "channeldown" then
        surf(-1)
    else if key = "options" then
        showBanner()
    else if key = "replay" then
        tune(m.picked)
        showBanner()
    else
        return false
    end if
    return true
end function
