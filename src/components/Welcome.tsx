import { useState } from 'react'
import { m } from 'motion/react'
import { FlyingSky, Illustration } from './Illustration'
import { Button } from './ui'

export const developerCredit = 'Pruthvi141'
export function Welcome({ launching, onName }: { launching: boolean; onName: (name: string) => void }) {
  const [name, setName] = useState('')
  return <section className="launch-screen">
    {launching ? <m.div className="launch-inner launch-splash" initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .28 }}>
      <FlyingSky variant="splash" />
      <Illustration reveal float expression="celebrate" />
      <h1>English4u</h1>
      <p className="splash-dev">{developerCredit}</p>
      <span className="splash-loader" aria-hidden><i /></span>
    </m.div> :
      <form className="launch-inner onboarding" onSubmit={event => {
        event.preventDefault()
        if (name.trim()) onName(name.trim())
      }}>
        <Illustration reveal float expression="celebrate" />
        <p>Welcome to English4u</p><h1>What should we call you?</h1>
        <label className="field">Your name
          <input name="display-name" autoComplete="given-name" maxLength={40} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <Button type="submit" className="primary" disabled={!name.trim()}>Continue</Button>
      </form>}
  </section>
}
