import { useState } from 'react'
import UploadZone from './components/UploadZone.jsx'
import ProcessingScreen from './components/ProcessingScreen.jsx'
import ReportView from './components/ReportView.jsx'
import styles from './App.module.css'

export default function App() {
  const [stage, setStage] = useState('upload') // upload | processing | report
  const [report, setReport] = useState(null)
  const [error, setError] = useState(null)

  function handleUploadStart() {
    setError(null)
    setStage('processing')
  }

  function handleReportReady(data) {
    setReport(data)
    setStage('report')
  }

  function handleError(msg) {
    setError(msg)
    setStage('upload')
  }

  function handleReset() {
    setReport(null)
    setError(null)
    setStage('upload')
  }

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <span className={styles.logoIcon}>⚙️</span>
            <div>
              <div className={styles.logoTitle}>Manufacturing Intelligence</div>
              <div className={styles.logoSub}>AI-Powered Project Analysis</div>
            </div>
          </div>
          {stage === 'report' && (
            <button className={styles.newBtn} onClick={handleReset}>
              + New Analysis
            </button>
          )}
        </div>
      </header>

      <main className={styles.main}>
        {stage === 'upload' && (
          <UploadZone
            onUploadStart={handleUploadStart}
            onReportReady={handleReportReady}
            onError={handleError}
            error={error}
          />
        )}
        {stage === 'processing' && <ProcessingScreen />}
        {stage === 'report' && <ReportView report={report} onReset={handleReset} />}
      </main>

      <footer className={styles.footer}>
        Powered by Gemini 1.5 Pro · Google Search Grounding
      </footer>
    </div>
  )
}
