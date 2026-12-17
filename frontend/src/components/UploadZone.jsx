import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import axios from 'axios'
import styles from './UploadZone.module.css'

const API_BASE = 'http://localhost:8000'

const ACCEPTED = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-excel': ['.xls'],
  'text/csv': ['.csv'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
}

export default function UploadZone({ onUploadStart, onReportReady, onError, error }) {
  const [files, setFiles] = useState([])

  const onDrop = useCallback((accepted, rejected) => {
    if (rejected.length > 0) {
      onError(`Unsupported file type. Upload PDF, Excel, Word, or CSV files only.`)
      return
    }
    setFiles(prev => {
      const existing = new Set(prev.map(f => f.name))
      const newOnes = accepted.filter(f => !existing.has(f.name))
      return [...prev, ...newOnes].slice(0, 10)
    })
  }, [onError])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED,
    maxFiles: 10,
    multiple: true,
  })

  function removeFile(name) {
    setFiles(prev => prev.filter(f => f.name !== name))
  }

  async function handleAnalyze() {
    if (files.length === 0) return
    onUploadStart()

    const formData = new FormData()
    files.forEach(f => formData.append('files', f))

    try {
      const res = await axios.post(`${API_BASE}/analyze`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300000, // 5 min — Gemini can be slow on large docs
      })
      onReportReady(res.data)
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Analysis failed. Check backend connection.'
      onError(msg)
    }
  }

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  function getDocIcon(name) {
    const ext = name.split('.').pop().toLowerCase()
    if (ext === 'pdf') return '📄'
    if (['xlsx', 'xls', 'csv'].includes(ext)) return '📊'
    if (ext === 'docx') return '📝'
    return '📎'
  }

  return (
    <div className={styles.container}>
      <div className={styles.hero}>
        <h1 className={styles.title}>Techno-Commercial Intelligence</h1>
        <p className={styles.subtitle}>
          Upload vendor quotations, BOQs, and technical specs. Get instant AI-powered analysis,
          discrepancy detection, cost optimisation, and competitor benchmarking.
        </p>
      </div>

      <div className={styles.card}>
        <div
          {...getRootProps()}
          className={`${styles.dropzone} ${isDragActive ? styles.active : ''}`}
        >
          <input {...getInputProps()} />
          <div className={styles.dropContent}>
            <div className={styles.dropIcon}>📂</div>
            {isDragActive ? (
              <p className={styles.dropText}>Drop files here…</p>
            ) : (
              <>
                <p className={styles.dropText}>Drag & drop documents here</p>
                <p className={styles.dropHint}>or click to browse</p>
                <div className={styles.supportedTypes}>
                  <span>PDF</span><span>Excel</span><span>Word</span><span>CSV</span>
                </div>
                <p className={styles.dropLimit}>Up to 10 files · 20 MB each</p>
              </>
            )}
          </div>
        </div>

        {files.length > 0 && (
          <div className={styles.fileList}>
            <div className={styles.fileListHeader}>
              <span>{files.length} file{files.length > 1 ? 's' : ''} selected</span>
              <button className={styles.clearAll} onClick={() => setFiles([])}>Clear all</button>
            </div>
            {files.map(f => (
              <div key={f.name} className={styles.fileItem}>
                <span className={styles.fileIcon}>{getDocIcon(f.name)}</span>
                <div className={styles.fileInfo}>
                  <span className={styles.fileName}>{f.name}</span>
                  <span className={styles.fileSize}>{formatSize(f.size)}</span>
                </div>
                <button className={styles.removeFile} onClick={() => removeFile(f.name)}>✕</button>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className={styles.error}>
            <span>⚠️</span> {error}
          </div>
        )}

        <button
          className={styles.analyzeBtn}
          onClick={handleAnalyze}
          disabled={files.length === 0}
        >
          {files.length === 0 ? 'Upload documents to begin' : `Analyze ${files.length} Document${files.length > 1 ? 's' : ''} →`}
        </button>
      </div>

      <div className={styles.features}>
        {[
          { icon: '🔍', title: 'Extraction', desc: 'Line items, specs, pricing, and commercial terms pulled from every document' },
          { icon: '⚖️', title: 'Comparison', desc: 'Side-by-side vendor comparison on price, compliance, and delivery' },
          { icon: '⚠️', title: 'Discrepancies', desc: 'Flags spec mismatches, missing items, pricing anomalies automatically' },
          { icon: '🌐', title: 'Market Intel', desc: 'Live competitor benchmarking via Google Search grounding' },
        ].map(f => (
          <div key={f.title} className={styles.featureCard}>
            <div className={styles.featureIcon}>{f.icon}</div>
            <div className={styles.featureTitle}>{f.title}</div>
            <div className={styles.featureDesc}>{f.desc}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
