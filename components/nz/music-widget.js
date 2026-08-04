'use client'
import { useEffect, useRef, useState } from 'react'
import { Play, Pause, Volume2, VolumeX } from 'lucide-react'
import { useOverride, useEditMode } from '@/lib/homepage/edit-context'

// Ambient background music via YouTube IFrame API (audio-only usage).
// Auto-attempts autoplay muted; first user click unmutes.
const DEFAULT_YT_ID = 'neV3EPgvZ3g'

export default function MusicWidget() {
  const editMode = useEditMode()
  // Override knobs.
  const enabled       = useOverride('music.enabled', true)
  const ytId          = String(useOverride('music.youtubeId', DEFAULT_YT_ID)).slice(0, 32)
  const volume        = Math.max(0, Math.min(100, Number(useOverride('music.volume', 25)) || 0))
  const autoplay      = useOverride('music.autoplay', true)
  const startMuted    = useOverride('music.startMuted', true)
  const loop          = useOverride('music.loop', true)
  const showControl   = useOverride('music.showControl', true)
  const position      = useOverride('music.position', 'bottom-left') // bottom-left | bottom-right | top-left | top-right
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(startMuted)
  const [hidden, setHidden] = useState(false)
  const playerRef = useRef(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!enabled) return
    // Load YouTube IFrame API once
    if (!window.YT) {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      tag.async = true
      document.body.appendChild(tag)
    }
    const build = () => {
      if (!window.YT || !window.YT.Player || !containerRef.current) return
      playerRef.current = new window.YT.Player(containerRef.current, {
        height: '0', width: '0', videoId: ytId,
        playerVars: { autoplay: autoplay ? 1 : 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, loop: loop ? 1 : 0, playlist: ytId },
        events: {
          onReady: (e) => {
            setReady(true)
            try {
              e.target.setVolume(volume)
              if (startMuted) e.target.mute()
              if (autoplay) e.target.playVideo()
            } catch (_e) { void 0 }
            setPlaying(!!autoplay); setMuted(!!startMuted)
          },
          onStateChange: (e) => {
            if (loop && e.data === window.YT.PlayerState.ENDED) { try { e.target.playVideo() } catch (_e) { void 0 } }
            setPlaying(e.data === window.YT.PlayerState.PLAYING)
          },
        },
      })
    }
    if (window.YT && window.YT.Player) build()
    else window.onYouTubeIframeAPIReady = build

    // On first user click, unmute and play (respects browser autoplay restrictions).
    const onFirstGesture = () => {
      if (!playerRef.current) return
      try { playerRef.current.unMute(); playerRef.current.setVolume(volume); if (autoplay) playerRef.current.playVideo() } catch (_e) { void 0 }
      setMuted(false); if (autoplay) setPlaying(true)
      window.removeEventListener('click', onFirstGesture, true)
      window.removeEventListener('keydown', onFirstGesture, true)
      window.removeEventListener('touchstart', onFirstGesture, true)
    }
    window.addEventListener('click', onFirstGesture, true)
    window.addEventListener('keydown', onFirstGesture, true)
    window.addEventListener('touchstart', onFirstGesture, true)
    return () => {
      window.removeEventListener('click', onFirstGesture, true)
      window.removeEventListener('keydown', onFirstGesture, true)
      window.removeEventListener('touchstart', onFirstGesture, true)
      try { playerRef.current?.destroy?.() } catch (_e) { void 0 }
      playerRef.current = null
    }
  }, [enabled, ytId, volume, autoplay, startMuted, loop])

  const toggle = () => {
    const p = playerRef.current; if (!p) return
    try {
      if (playing) { p.pauseVideo(); setPlaying(false) }
      else { p.playVideo(); setPlaying(true) }
    } catch (_e) { void 0 }
  }
  const toggleMute = () => {
    const p = playerRef.current; if (!p) return
    try {
      if (muted) { p.unMute(); p.setVolume(volume); setMuted(false) }
      else { p.mute(); setMuted(true) }
    } catch (_e) { void 0 }
  }

  if (!enabled) return null
  if (hidden) return null
  if (!showControl) {
    // Music still runs (autoplay + first-gesture unmute) but UI is hidden.
    return <div ref={containerRef} style={{position:'fixed',left:-9999,top:-9999,width:0,height:0,opacity:0,pointerEvents:'none'}} aria-hidden="true"/>
  }

  const posStyle = {
    'bottom-left':  { bottom: 20, left: 20 },
    'bottom-right': { bottom: 20, right: 20 },
    'top-left':     { top: 20,    left: 20 },
    'top-right':    { top: 20,    right: 20 },
  }[position] || { bottom: 20, left: 20 }

  return (
    <>
      <div ref={containerRef} style={{position:'fixed',left:-9999,top:-9999,width:0,height:0,opacity:0,pointerEvents:'none'}} aria-hidden="true"/>
      <div className="fixed z-40 flex items-center gap-1 nz-glass rounded-full px-2 py-1.5 shadow-xl backdrop-blur-md"
        data-nz-edit-id="music.widget" data-nz-edit-type="music-widget" data-nz-editable={editMode?'1':undefined}
        style={{...posStyle, border:'1px solid rgba(255,139,61,0.3)'}}>
        <button onClick={toggle} disabled={!ready} title={playing ? 'Pause music' : 'Play music'} className="nz-orange-btn rounded-full w-8 h-8 inline-flex items-center justify-center disabled:opacity-40">
          {playing ? <Pause className="w-3.5 h-3.5"/> : <Play className="w-3.5 h-3.5"/>}
        </button>
        <button onClick={toggleMute} disabled={!ready} title={muted ? 'Unmute' : 'Mute'} className="text-white/70 hover:text-white w-7 h-7 inline-flex items-center justify-center">
          {muted ? <VolumeX className="w-3.5 h-3.5"/> : <Volume2 className="w-3.5 h-3.5"/>}
        </button>
        <button onClick={()=>setHidden(true)} title="Hide" className="text-white/40 hover:text-white/70 text-xs px-1.5">✕</button>
      </div>
    </>
  )
}
