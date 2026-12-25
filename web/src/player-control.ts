import {
  HEALTHY_MS,
  SHORT_GAP_SEC,
  STALL_LIMIT_MS,
  START_LIMIT_MS,
  badgeFor,
  isOffLive,
  isPastEnd,
  liveOffsetSec,
  retryDelayMs,
  startWatch,
  stepWatch,
  type Airing,
  type Badge,
  type Phase,
} from './playback'

export interface PlayerStatus {
  phase: Phase
  badge: Badge
}

export interface PlayerControl {
  /** Put an airing on. For the one already on, this only takes note of a new end. */
  tune(airing: Airing | null): void
  goLive(): void
  startOver(): void
  destroy(): void
}

interface Surroundings {
  page: EventTarget & { readonly hidden: boolean }
  network: EventTarget
}

/** Browsers may pause a video themselves right after its tab is hidden. */
const HIDE_PAUSE_MS = 2_000

/**
 * Drives one <video> for as long as it is on the page. The element is reused for
 * every programme, so its volume, mute and full screen carry over.
 */
export function createPlayerControl(
  video: HTMLVideoElement,
  { page, network }: Surroundings,
  report: (status: PlayerStatus) => void,
): PlayerControl {
  let airing: Airing | null = null
  let channelId: string | null = null
  let status: PlayerStatus = { phase: 'idle', badge: 'none' }

  // What the viewer asked for.
  let wantsLive = true
  let held = false // paused by the viewer
  let resumeAt = 0 // their own spot, when not live

  // How the current load is going.
  let loadNo = 0
  let ready = false // length known, seeking works
  let played = false
  let everPlayed = false
  let refused = false
  let ourPause = false // the next pause event is our doing, not the viewer's
  let tries = 0
  let playingSince = 0
  let watch = startWatch(0, Date.now())
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let hiddenAt = page.hidden ? Date.now() : 0

  const live = () => (airing ? liveOffsetSec(airing.startSec, Date.now()) : 0)
  const drift = () => live() - video.currentTime

  function setPhase(phase: Phase) {
    if (phase === 'playing' && status.phase !== 'playing') playingSince = Date.now()
    const badge = badgeFor(phase, drift(), !isPastEnd(live(), video.duration))
    if (phase === status.phase && badge === status.badge) return
    status = { phase, badge }
    report(status)
  }

  function play() {
    const mine = loadNo
    video.play()?.catch((err: Error) => {
      // AbortError only means another programme was put on in the meantime.
      if (mine !== loadNo || err?.name !== 'NotAllowedError') return
      refused = true
      if (ready || status.phase !== 'trouble') setPhase('blocked')
    })
  }

  function load() {
    if (!airing?.url) return
    clearTimeout(retryTimer)
    loadNo++
    ready = false
    played = false
    refused = false
    ourPause = false
    // Said now, not once the length is known: phones may fetch nothing before a press.
    if (status.phase !== 'trouble') setPhase(held ? 'paused' : 'loading')
    video.src = airing.url
    video.load()
    watch = startWatch(0, Date.now())
    // Ask to play now rather than when the file answers, while the browser still
    // counts the viewer's press. The seek to the live spot follows in onMetadata.
    if (!held) play()
  }

  function rest() {
    if (video.paused) return
    ourPause = true
    video.pause()
  }

  function unload() {
    loadNo++
    ready = false
    clearTimeout(retryTimer)
    if (!video.hasAttribute('src')) return
    video.pause()
    video.removeAttribute('src')
    video.load() // also drops the pause event
  }

  /** The file has nothing for this moment. */
  function finish() {
    if (airing && airing.endSec - Date.now() / 1000 > SHORT_GAP_SEC) setPhase('over')
    rest()
  }

  function fail() {
    ready = false
    setPhase('trouble')
    const wait = retryDelayMs(tries)
    if (wait === null) return
    tries++
    retryTimer = setTimeout(load, wait)
  }

  function playFrom(spot: number) {
    video.currentTime = spot
    watch = startWatch(video.currentTime, Date.now())
    setPhase('buffering')
    play()
  }

  function goLive() {
    if (!airing?.url) return
    held = false
    wantsLive = true
    refused = false
    if (!ready) {
      setPhase('loading')
      play()
      return
    }
    if (isPastEnd(live(), video.duration)) {
      finish()
      return
    }
    playFrom(live())
  }

  function startOver() {
    if (!airing?.url) return
    held = false
    wantsLive = false
    resumeAt = 0
    if (ready) playFrom(0)
    else {
      setPhase('loading')
      play()
    }
  }

  /** Back from another tab or from sleep. */
  function catchUp() {
    if (!airing || !ready || held || page.hidden) return
    if (status.phase === 'blocked' || status.phase === 'trouble' || status.phase === 'over') return
    if (Date.now() / 1000 >= airing.endSec) return // the next programme is about to be put on
    const stopped = video.paused && !video.ended
    if (wantsLive && (stopped || isOffLive(drift()))) goLive()
    else if (stopped) play() // the browser stopped it, so carry on from their own spot
  }

  function check() {
    if (!airing?.url) return
    const now = Date.now()
    const { phase } = status
    if (ready && !wantsLive) resumeAt = video.currentTime
    const moved = video.currentTime !== watch.position
    // A tab opened in the background may load nothing until someone looks at it.
    const unseen = page.hidden && !everPlayed
    const step = stepWatch(watch, {
      ms: now,
      position: video.currentTime,
      shouldMove: !video.paused && !unseen && phase !== 'trouble' && phase !== 'over' && phase !== 'blocked',
      limitMs: played ? STALL_LIMIT_MS : START_LIMIT_MS,
    })
    watch = step.watch
    if (step.verdict === 'jumped') catchUp()
    else if (step.verdict === 'slow' && phase === 'playing') setPhase('buffering')
    else if (phase === 'buffering' && moved && played) setPhase('playing')
    else if (step.verdict === 'stuck') {
      if (retryDelayMs(tries) === null) setPhase('trouble')
      else {
        tries++
        load()
      }
    }
    if (status.phase === 'playing' && now - playingSince > HEALTHY_MS) tries = 0
    setPhase(status.phase) // the badge can change with the clock alone
  }

  const onVideo: Record<string, () => void> = {
    loadedmetadata() {
      if (!airing?.url) return
      ready = true
      const spot = wantsLive ? live() : resumeAt
      if (isPastEnd(spot, video.duration)) {
        finish()
        return
      }
      video.currentTime = spot
      if (held) setPhase('paused')
      else if (refused) setPhase('blocked')
    },
    playing() {
      if (!airing?.url) return
      played = everPlayed = true
      setPhase('playing')
    },
    waiting() {
      // Also after a pause so long that the browser has nothing left to play.
      if (status.phase === 'playing' || (status.phase === 'paused' && !held)) setPhase('buffering')
    },
    play() {
      held = false
      if (!ready) {
        refused = false
        if (status.phase === 'paused' || status.phase === 'blocked') setPhase('loading')
        return
      }
      // Started from the video's own controls while the TV was "off".
      if (status.phase === 'blocked') goLive()
      else wantsLive = !isOffLive(drift())
    },
    pause() {
      if (ourPause) {
        ourPause = false
        return
      }
      if (!airing?.url || video.ended || status.phase === 'trouble') return
      if (page.hidden && Date.now() - hiddenAt < HIDE_PAUSE_MS) return
      held = true
      if (ready) {
        wantsLive = false
        resumeAt = video.currentTime
      }
      setPhase('paused')
    },
    seeking() {
      if (!ready) return
      wantsLive = !isOffLive(drift())
      resumeAt = video.currentTime
      setPhase(status.phase)
    },
    ended() {
      if (airing?.url) finish()
    },
    error() {
      if (airing?.url) fail()
    },
  }

  function onVisibility() {
    if (page.hidden) hiddenAt = Date.now()
    else catchUp()
  }

  function onOnline() {
    if (status.phase !== 'trouble') return
    tries = 0
    load()
  }

  for (const [name, fn] of Object.entries(onVideo)) video.addEventListener(name, fn)
  page.addEventListener('visibilitychange', onVisibility)
  network.addEventListener('online', onOnline)
  const checkTimer = setInterval(check, 1000)

  return {
    tune(next) {
      const same = next !== null && next.key === airing?.key
      airing = next
      if (same) return
      clearTimeout(retryTimer)
      tries = 0
      wantsLive = true
      // A pause outlasts the end of a programme, but not a change of channel.
      if (next && next.channelId !== channelId) held = false
      if (next) channelId = next.channelId
      if (!next?.url) {
        unload()
        setPhase('idle')
        return
      }
      setPhase(held ? 'paused' : 'loading')
      load()
    },
    goLive,
    startOver,
    destroy() {
      clearInterval(checkTimer)
      for (const [name, fn] of Object.entries(onVideo)) video.removeEventListener(name, fn)
      page.removeEventListener('visibilitychange', onVisibility)
      network.removeEventListener('online', onOnline)
      airing = null
      unload()
    },
  }
}
