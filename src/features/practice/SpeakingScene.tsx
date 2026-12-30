import { memo, useEffect, useMemo, useState } from 'react'
import { Lightbulb, Volume2 } from 'lucide-react'
import { FlyingSky, Illustration, type MascotTier } from '../../components/Illustration'
import { composeScene, sceneTermObserved } from '../../lib/scene-catalog'
import { VocabularyObject } from './VocabularyObject'
import './speaking-scene.css'

type Scene = ReturnType<typeof composeScene>['scene']
type Pose = 'narrating' | 'preparing' | 'listening' | 'processing' | 'success' | 'retry' | 'paused' | 'idle'

const faces = {
  narrating: 'narrate', preparing: 'think', listening: 'attentive', processing: 'think',
  success: 'celebrate', retry: 'encourage', paused: 'rest', idle: 'idle',
} as const

function SceneProp({ scene, focal }: { scene: Scene; focal?: Parameters<typeof VocabularyObject>[0]['kind'] }) {
  if (focal === 'bus') return <g className="scene-art-bus">
    <path d="M120 132h184" strokeDasharray="12 9" stroke="var(--scene-mark)" />
    <path d="M281 126V55" /><rect x="265" y="41" width="33" height="24" rx="7" fill="#cee6ed" />
    <path d="M273 48h17m-17 8h17" />
    <g transform="translate(150 47) scale(1.15)"><VocabularyObject kind="bus" /></g>
  </g>
  if (focal === 'bed') return <g>
    <path d="M281 36q-20 0-20 19t20 19q-13-17 0-38Z" fill="#f7dea0" />
    <path d="m302 76 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" fill="#cdbbea" />
    <g transform="translate(153 51) scale(1.15)"><VocabularyObject kind="bed" /></g>
  </g>
  if (focal === 'family') return <g>
    <path d="M267 56c-18-20-33 8 0 25 33-17 18-45 0-25Z" fill="#efb0ad" />
    <g transform="translate(155 49) scale(1.1)"><VocabularyObject kind="family" /></g>
  </g>
  if (focal && ['dog', 'cat', 'bird', 'umbrella', 'bicycle', 'camera', 'music', 'train', 'computer', 'bus', 'shirt', 'sun', 'bed', 'family', 'window', 'chair', 'plate', 'table', 'parcel', 'car', 'washer', 'medicine', 'water', 'cake', 'fruit', 'ticket'].includes(focal)) {
    return <g transform="translate(170 44) scale(1.25)"><VocabularyObject kind={focal} /></g>
  }
  switch (scene) {
    case 'travel': return <g className="scene-art-travel">
      <path d="M21 117c29-22 63-21 83-6s2 33-20 26-9-29 15-36l23-5" fill="none" stroke="var(--scene-ink)" strokeOpacity=".45" strokeDasharray="4 7" />
      <g transform="translate(113 61)" className="scene-plane">
        <path d="M12 39 166 1l-45 72-40-21-22 18-8-23z" fill="#e9f9ff" />
        <path d="M51 47 166 1 81 52l-22 18z" fill="#8bdcf6" />
        <path d="m81 52 85-51-45 72z" fill="#c0efff" />
        <path d="m51 47 30 5" fill="none" />
      </g>
      <g transform="translate(261 89) rotate(8)">
        <rect x="0" y="0" width="35" height="33" rx="8" fill="#ffd579" />
        <path d="M11 0v-6h13v6M7 13h22M17 13v6" fill="none" />
      </g>
    </g>
    case 'food': return <g className="scene-art-food">
      <ellipse cx="181" cy="131" rx="114" ry="9" fill="#f9c0a8" />
      <path d="M193 72c12-5 28-3 29 11 1 13-12 21-26 18" fill="none" strokeWidth="10" stroke="#dc8e73" />
      <path d="M193 72c12-5 28-3 29 11 1 13-12 21-26 18" fill="none" />
      <path d="M129 56h71l-5 50a19 19 0 0 1-19 17h-23a19 19 0 0 1-19-17z" fill="#f5a78b" />
      <ellipse cx="164.5" cy="56" rx="35.5" ry="10" fill="#ffe4b3" />
      <path d="M139 57c10 4 40 4 50 0m-49 22 2 14" fill="none" stroke="#fff3df" strokeWidth="4" />
      <path className="scene-steam" d="M153 40c-10-9 8-11 4-22m20 22c-7-7 6-11 5-17" fill="none" stroke="var(--scene-mark)" />
      <path d="M165 78v19" fill="none" />
      <path d="M156 94h18v16h-18z" fill="#fff1cd" />
      <path d="M229 109c-4-19 16-24 26-16 13-6 24 5 20 17-3 12-15 22-22 19-10 4-21-8-24-20z" fill="#f78178" />
      <path d="M252 96c-2-9 4-18 15-19-1 10-6 15-15 19z" fill="#9bd96d" />
      <path d="m239 105 2 6m24-7-2 5" fill="none" stroke="#fff2d6" />
    </g>
    case 'study': return <g className="scene-art-study">
      <path d="M81 112c18-28 46-37 85-29 43-8 78 5 91 29l-14 25c-23-11-55-9-77-2-29-8-62-8-79 0z" fill="#75a9d8" />
      <path d="M94 86c20-15 48-18 72-7 30-10 54-6 77 9v39c-23-9-51-10-77-1-26-9-54-9-72 0z" fill="#fff9e9" />
      <path d="M166 80v46m-58-29c13-5 26-5 42-1m-42 12c12-4 28-3 42 0m31-12c14-5 29-4 44 1m-44 10c13-4 29-3 43 1" fill="none" stroke="var(--scene-ink)" strokeOpacity=".45" />
      <path d="M196 80v25l8-4 8 7V80z" fill="#f6a884" />
      <g transform="translate(240 69) rotate(27)">
        <path d="M0 0h13v53l-7 14-6-14z" fill="#f5bc54" />
        <path d="M0 53h13l-7 14z" fill="#fff1cb" />
        <path d="M0 0v-10a6.5 6.5 0 0 1 13 0V0z" fill="#ed8f91" />
        <path d="M7 8v39" fill="none" stroke="#ffeb9b" />
      </g>
    </g>
    case 'work': return <g className="scene-art-work">
      <path d="M96 60h116a11 11 0 0 1 11 11v51H85V71a11 11 0 0 1 11-11z" fill="#a997da" />
      <path d="M96 71h116v44H96z" fill="#f7f1ff" />
      <path d="M72 121h163l-6 9a10 10 0 0 1-9 4H88a10 10 0 0 1-9-4z" fill="#c7b9e7" />
      <path d="M107 87h34m-34 11h22m46 4 7-10 8 3 10-14" fill="none" stroke="#65588e" />
      <path d="M177 105h24" fill="none" stroke="#b9a8d7" />
      <path d="M235 99v-11h22v11" fill="none" />
      <rect x="221" y="98" width="56" height="35" rx="8" fill="#e4ac86" />
      <path d="M222 111c15 10 39 10 54 0m-28 3v8" fill="none" />
    </g>
    case 'nature': return <g className="scene-art-nature">
      <path d="M226 122c26 7 46-6 40-29-5-18-19-13-15-2 4 15-5 20-18 15" fill="#e9a269" />
      <path d="M181 108c-4-20 8-33 22-33 15 0 24 19 24 37 0 16-12 20-25 20-14 0-22-9-21-24z" fill="#e9a269" />
      <path d="m181 71 4-28 20 14a35 35 0 0 1 15 0l20-14 2 26c13 15 2 36-26 36s-48-17-35-34z" fill="#ffbc82" />
      <path d="m189 50 13 11-13 6zm47 1-12 11 11 4z" fill="#f18d8c" stroke="none" />
      <path d="M202 80q3-4 6 0m14 0q3-4 6 0m-17 7 5 3 4-3m-4 3q-4 6-9 2m9-2q4 6 9 2M193 88l-11-2m12 9-11 2m55-9 11-2m-11 9 10 2" fill="none" />
      <path d="M285 123c-3-16 1-23 12-30 2 12-5 17-12 20m-2 10c-1-11-8-16-17-18 0 9 8 15 17 14" fill="#a6db7c" />
      <path d="M50 120c-1-18 7-24 18-28-1 13-8 20-18 21m-2 7c-1-10-5-15-16-19 0 9 7 15 16 15" fill="#a6db7c" />
    </g>
    default: return <g className="scene-art-conversation">
      <path d="M161 58c0-12 10-22 22-22h59a22 22 0 0 1 22 22v35a22 22 0 0 1-22 22h-7l7 17-24-17h-35a22 22 0 0 1-22-22z" fill="#b9a4e2" />
      <path d="M176 64v-5a9 9 0 0 1 9-9h24" fill="none" stroke="#ede3ff" strokeWidth="4" />
      <path d="M190 79q4 7 8 0m22 0q4 7 8 0m-22 10q4 7 9 0" fill="none" />
      <path d="M184 88h5m41 0h5" stroke="#eb919c" strokeWidth="4" />
      <path d="M279 50v15m-7-8h14M265 33l9-7m-102-5-7-8" fill="none" stroke="var(--scene-mark)" />
      <circle cx="288" cy="83" r="4" fill="#f2cc62" stroke="none" />
    </g>
  }
}

export const SpeakingScene = memo(function SpeakingScene({ topic, text, pose, mediaPlaying, heard, tier, onReplay, onCue, cueOpen, transcript = '', showWords = true }: {
  topic: string
  text: string
  pose: Pose
  mediaPlaying: boolean
  heard: boolean
  tier: MascotTier
  onReplay?: () => void
  onCue?: () => void
  cueOpen: boolean
  transcript?: string
  showWords?: boolean
}) {
  const composition = useMemo(() => composeScene(text, topic), [text, topic])
  const { scene } = composition
  const [selected, setSelected] = useState('')
  useEffect(() => setSelected(''), [text])
  const interactive = pose === 'idle' || pose === 'paused' || pose === 'retry'
  const expression = pose === 'narrating' && !mediaPlaying ? 'think' : faces[pose]
  return <div className="speaking-scene" data-scene={scene} data-pose={pose} data-heard={heard || undefined} data-motion={composition.motionAllowed}>
    <FlyingSky variant="session" active={composition.motionAllowed && (mediaPlaying || pose === 'success')} />
    <svg viewBox="0 0 340 146" className="scene-landscape" aria-hidden focusable="false">
      <ellipse cx="170" cy="130" rx="147" ry="11" className="scene-shadow" />
      <path d="M17 128c7-21 33-23 59-24 46-2 73-12 127-11 56 2 94 9 117 35z" className="scene-ground" />
      <path d="M23 127c20-7 32-7 47-7m234 6c-13-7-26-7-35-7" className="scene-detail" />
      <path d="M31 50h46a7 7 0 0 0-6-11 13 13 0 0 0-24-3 9 9 0 0 0-16 7 4 4 0 0 0 0 7zm231-21h39a5 5 0 0 0-5-8 10 10 0 0 0-18-3 7 7 0 0 0-10 4 4 4 0 0 0-6 7z" className="scene-cloud" />
      <path d="M44 76l10-4m-8 14h13m224-43 6-6m2 13 12-3" className="scene-response" />
    </svg>
    <div className="scene-buddy">
      <Illustration expression={expression} tier={tier} />
      {onReplay && <button className="scene-hotspot" type="button" aria-label="Replay reference with the practice buddy" onClick={onReplay}>
        <Volume2 size={15} aria-hidden />
      </button>}
    </div>
    <svg viewBox="0 0 340 146" className="scene-prop" aria-hidden focusable="false"
      stroke="var(--scene-ink)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
      <SceneProp scene={scene} focal={composition.focal} />
    </svg>
    <div className="vocabulary-objects" aria-label="Sentence picture cues">
      {composition.objects.map((object, index) => <button key={object.kind} type="button"
        className="vocabulary-object" data-observed={sceneTermObserved(object.terms, transcript) || undefined}
        disabled={!interactive} aria-label={showWords ? `Picture cue for ${object.terms.join(', ') || object.kind}` : `Picture cue ${index + 1}`}
        aria-expanded={selected === object.kind}
        onClick={() => setSelected(selected === object.kind ? '' : object.kind)}>
        <VocabularyObject kind={object.kind} />
        {showWords && <span>{object.terms[0] || 'Speaking cue'}</span>}
      </button>)}
    </div>
    {interactive && selected && <p className="scene-vocabulary-cue" role="status">
      {composition.objects.find(object => object.kind === selected)?.cue}
    </p>}
    {onCue && <button className="scene-cue-button" type="button" aria-label="Show practice cue" aria-expanded={cueOpen} onClick={onCue}>
      <Lightbulb size={18} aria-hidden />
    </button>}
  </div>
})
