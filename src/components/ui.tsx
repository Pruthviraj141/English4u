import { useId, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { AudioLines, BriefcaseBusiness, MessageCircle, X } from 'lucide-react'
import type { Mode } from '../data/content'

export const modeInfo = {
  shadowing: { title: 'Shadowing', note: 'Listen closely. Say it back.', icon: AudioLines, accent: 'teal' },
  free: { title: 'Free speaking', note: 'Find the words as you go.', icon: MessageCircle, accent: 'coral' },
  interview: { title: 'Interview practice', note: 'Rehearse HR and technical questions.', icon: BriefcaseBusiness, accent: 'blue' },
}
export const spring = { type: 'spring' as const, stiffness: 490, damping: 34 }
export const selectionGlide = { duration: .2, ease: [0.2, 0.75, 0.25, 1] as const }
export function Button({ className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`button ${className}`} {...props}>{children}</button>
}
export function IconButton({ label, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <Button className="icon-button" aria-label={label} {...props}>{children}</Button>
}
export function ModeIcon({ mode }: { mode: Mode }) {
  const { icon: Icon, accent } = modeInfo[mode]
  return <span className={`mode-icon ${accent}`}><Icon size={22} aria-hidden /></span>
}
export function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return <header className="screen-heading"><h1>{title}</h1><p>{subtitle}</p></header>
}
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (document.activeElement === document.body && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])
  return <m.dialog layoutRoot layoutScroll ref={ref} className="sheet-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === ref.current) onClose() }}>
    <div className="sheet">
      <header className="sheet-heading"><h2>{title}</h2><IconButton label="Close" onClick={onClose}><X size={22} aria-hidden /></IconButton></header>
      {children}
    </div>
  </m.dialog>
}
export function Segments<T extends string>({ values, value, onChange, label }: {
  values: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string
}) {
  const indicatorId = useId()
  return <div className="segmented" role="group" aria-label={label}>
    {values.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
      {value === option.value && <m.span layoutId={indicatorId} className="segment-thumb" transition={selectionGlide} aria-hidden />}
      <span>{option.label}</span>
    </button>)}
  </div>
}
export function ScreenMotion({ name, children, direction = 1 }: { name: string; children: ReactNode; direction?: number }) {
  return <div className="screen-stack"><AnimatePresence initial={false} mode="popLayout">
    <m.div className="screen" key={name} initial={{ opacity: 0, x: direction * 10 }}
      animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -7 }} transition={{ duration: .17 }}>
      {children}
    </m.div>
  </AnimatePresence></div>
}
