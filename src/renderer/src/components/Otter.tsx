import type { BubbleState } from '../../../shared/types'
import catchFrame from '../assets/otty/catch.webp'
import cheer from '../assets/otty/cheer.webp'
import idle from '../assets/otty/idle.webp'
import idleBlink from '../assets/otty/idle-blink.webp'
import mouthOpen from '../assets/otty/mouth-open.webp'
import munch from '../assets/otty/munch.webp'
import sleepy from '../assets/otty/sleepy.webp'
import thinking from '../assets/otty/thinking.webp'
import tilt from '../assets/otty/tilt.webp'
import { RigOtty } from './RigOtty'

/** Main's states, plus the faces only the floating otter makes for itself (D-37, D-38). */
export type OtterFace = BubbleState | 'sleepy' | 'hungry' | 'munch' | 'caught'

const FRAMES: Record<OtterFace, string> = {
  idle,
  thinking,
  happy: cheer,
  oops: tilt,
  sleepy,
  hungry: mouthOpen,
  munch,
  caught: catchFrame
}

/**
 * Otty (D-95): runs the rigged `Tread` artboard over the painted frame (`idleFps={12}`, window gaze), while keeping
 * the painted frames as the fallback under reduced-motion or pre-load. Thinking bubbles stay drawn cleanly on top.
 */
export function Otter({ state = 'idle', size = 64 }: { state?: OtterFace; size?: number }) {
  return (
    <span className={`otter otter--${state}`} style={{ width: size, height: size }} aria-hidden="true">
      <span className="otter-body">
        <RigOtty
          src={FRAMES[state]}
          part="solo"
          artboard="Tread"
          mood={state}
          idleFps={12}
          lookMode="window"
          faceCenter={{ x: 0.54, y: 0.39 }}
          frameClassName="otter-frame"
          canvasClassName="otter-rig__canvas"
        />
        {state === 'idle' && <img className="otter-frame otter-frame--blink" src={idleBlink} alt="" draggable={false} />}
      </span>
      <svg className="otter-bubbles" viewBox="0 0 120 120">
        <circle cx="104" cy="22" r="5" />
        <circle cx="113" cy="9" r="3.4" />
        <circle cx="97" cy="7" r="2.4" />
      </svg>
    </span>
  )
}
