import { useState, useEffect } from 'react'
import styles from './ProcessingScreen.module.css'

const STEPS = [
  { icon: '📄', label: 'Parsing documents', desc: 'Extracting text from PDF, Excel, Word files' },
  { icon: '🤖', label: 'AI extraction', desc: 'Gemini identifying vendors, line items, specs, and pricing' },
  { icon: '⚖️', label: 'Techno-commercial analysis', desc: 'Comparing vendors, detecting discrepancies, optimisation' },
  { icon: '🌐', label: 'Competitor benchmarking', desc: 'Google Search grounding for live market intelligence' },
  { icon: '📋', label: 'Building report', desc: 'Assembling structured findings and recommendations' },
]

export default function ProcessingScreen() {
  const [currentStep, setCurrentStep] = useState(0)

  useEffect(() => {
    const timings = [4000, 15000, 20000, 30000, 45000]
    const timers = []
    let elapsed = 0
    for (let i = 0; i < STEPS.length; i++) {
      elapsed += (timings[i - 1] || 0)
      timers.push(setTimeout(() => setCurrentStep(i), i === 0 ? 0 : elapsed))
    }
    return () => timers.forEach(clearTimeout)
  }, [])

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.spinner} />
        <h2 className={styles.title}>Analyzing your documents…</h2>
        <p className={styles.subtitle}>This takes 1–3 minutes depending on document size.</p>

        <div className={styles.steps}>
          {STEPS.map((step, i) => {
            const status = i < currentStep ? 'done' : i === currentStep ? 'active' : 'pending'
            return (
              <div key={i} className={`${styles.step} ${styles[status]}`}>
                <div className={styles.stepLeft}>
                  <div className={styles.stepDot}>
                    {status === 'done' ? '✓' : status === 'active' ? <span className={styles.pulse} /> : ''}
                  </div>
                  {i < STEPS.length - 1 && <div className={styles.stepLine} />}
                </div>
                <div className={styles.stepRight}>
                  <div className={styles.stepIcon}>{step.icon}</div>
                  <div>
                    <div className={styles.stepLabel}>{step.label}</div>
                    <div className={styles.stepDesc}>{step.desc}</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className={styles.note}>
          ⚡ Powered by Gemini 1.5 Pro with Google Search grounding
        </div>
      </div>
    </div>
  )
}
