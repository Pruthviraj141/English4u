import { useState } from 'react'
import { m } from 'motion/react'
import { FlyingSky, Illustration, SplashHalo } from './Illustration'
import { Button } from './ui'

export const developerCredit = 'Pruthvi141'
export function Welcome({ launching, onName }: { launching: boolean; onName: (name: string) => void }) {
  const [name, setName] = useState('')
  return <section className="launch-screen">
    {launching ? <m.div className="launch-inner launch-splash" initial={{ opacity: 0, scale: .94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
      <FlyingSky variant="splash" />
      <div className="splash-mascot-wrap">
        <SplashHalo />
        <Illustration reveal float expression="celebrate" />
      </div>
      <m.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .34, delay: .08 }}>English4u</m.h1>
      <m.p className="splash-dev" initial={{ opacity: 0, y: 8 }} animate={{ opacity: .78, y: 0 }} transition={{ duration: .32, delay: .18 }}>{developerCredit}</m.p>
      <span className="splash-loader" aria-hidden><i /></span>
    </m.div> :
      <m.form className="launch-inner onboarding"
        initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 26 }}
        onSubmit={event => {
          event.preventDefault()
          if (name.trim()) onName(name.trim())
        }}>
        <div className="splash-mascot-wrap">
          <SplashHalo />
          <Illustration reveal float expression="celebrate" />
        </div>
        <p>Welcome to English4u</p><h1>What should we call you?</h1>
        <label className="field">Your name
          <input name="display-name" autoComplete="given-name" maxLength={40} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <Button type="submit" className="primary" disabled={!name.trim()}>Continue</Button>
      </m.form>}
  </section>
}
