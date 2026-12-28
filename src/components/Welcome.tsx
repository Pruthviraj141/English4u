import { useState } from 'react'
import { m } from 'motion/react'
import { Illustration } from './Illustration'
import { Button } from './ui'

export const developerCredit = 'Developed by Adarit Prithvi 141'
export function Welcome({ launching, onName }: { launching: boolean; onName: (name: string) => void }) {
  const [name, setName] = useState('')
  return <section className="launch-screen">
    {launching ? <m.div className="launch-inner" initial={{ opacity: .6 }} animate={{ opacity: 1 }} transition={{ duration: .25 }}>
      <Illustration reveal /><h1>English4u</h1><p>{developerCredit}</p>
    </m.div> :
      <form className="launch-inner onboarding" onSubmit={event => {
        event.preventDefault()
        if (name.trim()) onName(name.trim())
      }}>
        <Illustration reveal expression="celebrate" />
        <p>Welcome to English4u</p><h1>What should we call you?</h1>
        <label className="field">Your name
          <input name="display-name" autoComplete="given-name" maxLength={40} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <Button type="submit" className="primary" disabled={!name.trim()}>Continue</Button>
      </form>}
  </section>
}
