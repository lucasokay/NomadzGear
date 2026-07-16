'use client'
import { useEffect, useRef, useState } from 'react'
import { Play, Pause, Volume2, VolumeX } from 'lucide-react'

// Ambient background music via YouTube IFrame API (audio-only usage).
// Auto-attempts autoplay muted; first user click unmutes.
const YT_VIDEO_ID = 'neV3EPgvZ3g'

export default function MusicWidget() {
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [hidden, setHidden] = useState(false)
  const playerRef = useRef(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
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
        height: '0', width: '0', videoId: YT_VIDEO_ID,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, loop: 1, playlist: YT_VIDEO_ID },
        events: {
          onReady: (e) => {
            setReady(true)
            try { e.target.setVolume(25); e.target.mute(); e.target.playVideo() } catch (_e) { void 0 }
            setPlaying(true); setMuted(true)
          },
          onStateChange: (e) => {
            if (e.data === window.YT.PlayerState.ENDED) { try { e.target.playVideo() } catch (_e) { void 0 } }
            setPlaying(e.data === window.YT.PlayerState.PLAYING)
          },
        },
      })
    }
    if (window.YT && window.YT.Player) build()
    else window.onYouTubeIframeAPIReady = build

    // On first user click, unmute and play.
    const onFirstGesture = () => {
      if (!playerRef.current) return
      try { playerRef.current.unMute(); playerRef.current.setVolume(25); playerRef.current.playVideo() } catch (_e) { void 0 }
      setMuted(false); setPlaying(true)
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
    }
  }, [])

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
      if (muted) { p.unMute(); p.setVolume(25); setMuted(false) }
      else { p.mute(); setMuted(true) }
    } catch (_e) { void 0 }
  }

  if (hidden) return null

  return (
    <>
      <div ref={containerRef} style={{position:'fixed',left:-9999,top:-9999,width:0,height:0,opacity:0,pointerEvents:'none'}} aria-hidden="true"/>
      <div className="fixed bottom-5 left-5 z-40 flex items-center gap-1 nz-glass rounded-full px-2 py-1.5 shadow-xl backdrop-blur-md" style={{border:'1px solid rgba(255,139,61,0.3)'}}>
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
