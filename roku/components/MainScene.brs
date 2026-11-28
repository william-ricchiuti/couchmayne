' Remote URL to a channels.json (empty string = use the bundled pkg:/data copy).
' Set this to your deployed endpoint, e.g. "https://your-site.example/data/channels.json"
const REMOTE_DATA_URL = ""

sub init()
    m.video = m.top.FindNode("video")
    m.channelList = m.top.FindNode("channelList")
    m.status = m.top.FindNode("status")
    m.nowTitle = m.top.FindNode("nowTitle")
    m.nextTitle = m.top.FindNode("nextTitle")
    m.loader = m.top.FindNode("loader")

    m.doc = invalid

    m.channelList.ObserveField("itemFocused", "onChannelFocused")
    m.channelList.ObserveField("itemSelected", "onChannelSelected")

    m.loader.url = REMOTE_DATA_URL
    m.loader.ObserveField("response", "onDataLoaded")
    m.loader.control = "RUN"
end sub

sub onDataLoaded()
    raw = m.loader.response
    if raw = "" or raw = invalid then
        m.status.text = "Could not load channel data. Run `npm run curate`."
        return
    end if
    m.doc = ParseJson(raw)
    if m.doc = invalid then
        m.status.text = "Could not parse channel data."
        return
    end if
    populateList()
end sub

sub populateList()
    channels = m.doc.channels
    if channels = invalid then return

    content = CreateObject("roSGNode", "ContentNode")
    for each c in channels
        child = content.CreateChild("ContentNode")
        num = ""
        if c.number <> invalid then num = c.number.ToStr()
        child.title = num + "  " + c.name
    end for

    m.channelList.content = content
    m.channelList.SetFocus(true)
    m.channelList.jumpToItem = 0
    m.status.visible = false
end sub

sub onChannelFocused()
    if m.doc = invalid then return
    index = m.channelList.itemFocused
    channels = m.doc.channels
    if channels = invalid then return
    if index < 0 or index >= channels.Count() then return
    playChannel(channels[index])
end sub

sub onChannelSelected()
    ' OK also plays the focused channel (surfing model: focus already plays).
    onChannelFocused()
end sub

sub playChannel(channel as Object)
    np = nowPlaying(channel, m.doc.epoch, nowSeconds())
    if np = invalid or np.item = invalid then return
    item = np.item

    url = ""
    fmt = "mp4"
    if item.mp4Url <> invalid and item.mp4Url <> "" then
        url = item.mp4Url
    else if item.hlsUrl <> invalid and item.hlsUrl <> "" then
        url = item.hlsUrl
        fmt = "hls"
    end if

    if url <> "" then
        vc = CreateObject("roSGNode", "ContentNode")
        vc.url = url
        vc.streamFormat = fmt
        vc.title = item.title
        m.video.content = vc
        m.video.control = "play"
        m.video.seek = np.offsetSec
    end if

    m.nowTitle.text = item.title
    nxt = ""
    if np.next <> invalid then nxt = "NEXT: " + np.next.title
    m.nextTitle.text = nxt
end sub
