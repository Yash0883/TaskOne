import { useState, useRef } from 'react'
import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'
import styles from './ReportView.module.css'

const TABS = [
  { id: 'summary', label: '📋 Summary' },
  { id: 'extraction', label: '📄 Extraction' },
  { id: 'comparison', label: '⚖️ Comparison' },
  { id: 'discrepancies', label: '⚠️ Discrepancies' },
  { id: 'optimisation', label: '💡 Cost Optimisation' },
  { id: 'benchmarking', label: '🌐 Market Intel' },
]

export default function ReportView({ report, onReset }) {
  const [activeTab, setActiveTab] = useState('summary')
  const [exporting, setExporting] = useState(false)
  const reportRef = useRef(null)

  async function handleExportPDF() {
    setExporting(true)
    try {
      // Switch to summary for cover page, then capture all tabs
      const pdf = new jsPDF('p', 'mm', 'a4')
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const margin = 10

      // We'll render each tab content
      const tabIds = TABS.map(t => t.id)
      let firstPage = true

      for (const tabId of tabIds) {
        setActiveTab(tabId)
        await new Promise(r => setTimeout(r, 400)) // let DOM render

        const el = reportRef.current
        if (!el) continue

        const canvas = await html2canvas(el, {
          scale: 1.5,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
        })

        const imgData = canvas.toDataURL('image/jpeg', 0.85)
        const imgWidth = pageWidth - margin * 2
        const imgHeight = (canvas.height * imgWidth) / canvas.width

        let heightLeft = imgHeight
        let position = margin

        if (!firstPage) pdf.addPage()
        firstPage = false

        // Add tab title
        pdf.setFontSize(10)
        pdf.setTextColor(100)
        pdf.text(TABS.find(t => t.id === tabId)?.label || tabId, margin, 8)

        pdf.addImage(imgData, 'JPEG', margin, 12, imgWidth, Math.min(imgHeight, pageHeight - 20))
        heightLeft -= pageHeight - 22

        while (heightLeft > 0) {
          position -= pageHeight - 20
          pdf.addPage()
          pdf.addImage(imgData, 'JPEG', margin, margin + position, imgWidth, imgHeight)
          heightLeft -= pageHeight - 20
        }
      }

      const filename = `intelligence-report-${report.report_id?.slice(0, 8) || 'report'}.pdf`
      pdf.save(filename)
      setActiveTab('summary')
    } catch (err) {
      console.error('PDF export failed:', err)
      alert('PDF export failed. Try right-click → Print → Save as PDF instead.')
    } finally {
      setExporting(false)
    }
  }

  const exec = report.executive_summary || {}
  const docs = report.document_extractions || []
  const analysis = report.techno_commercial_analysis || {}
  const discrepancies = report.discrepancies || []
  const optimisation = report.cost_optimisation || []
  const benchmarks = report.competitor_benchmarking || {}

  return (
    <div className={styles.wrapper}>
      {/* Top bar */}
      <div className={styles.topBar}>
        <div className={styles.topLeft}>
          <div className={styles.reportTitle}>Intelligence Report</div>
          <div className={styles.reportMeta}>
            {report.generated_at} · {docs.length} document{docs.length !== 1 ? 's' : ''} · Session {report.report_id?.slice(0, 8)}
          </div>
        </div>
        <button
          className={styles.exportBtn}
          onClick={handleExportPDF}
          disabled={exporting}
        >
          {exporting ? '⏳ Exporting…' : '⬇️ Download PDF'}
        </button>
      </div>

      {/* Tabs */}
      <div className={styles.tabs}>
        {TABS.map(t => (
          <button
            key={t.id}
            className={`${styles.tab} ${activeTab === t.id ? styles.activeTab : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
            {t.id === 'discrepancies' && discrepancies.length > 0 && (
              <span className={`${styles.badge} ${discrepancies.some(d => d.severity === 'high') ? styles.badgeDanger : styles.badgeWarning}`}>
                {discrepancies.length}
              </span>
            )}
            {t.id === 'optimisation' && optimisation.length > 0 && (
              <span className={`${styles.badge} ${styles.badgeSuccess}`}>{optimisation.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* Report content */}
      <div ref={reportRef} className={styles.content}>
        {activeTab === 'summary' && <SummaryTab exec={exec} report={report} docs={docs} />}
        {activeTab === 'extraction' && <ExtractionTab docs={docs} />}
        {activeTab === 'comparison' && <ComparisonTab analysis={analysis} />}
        {activeTab === 'discrepancies' && <DiscrepanciesTab discrepancies={discrepancies} />}
        {activeTab === 'optimisation' && <OptimisationTab optimisation={optimisation} />}
        {activeTab === 'benchmarking' && <BenchmarkingTab benchmarks={benchmarks} />}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// SUMMARY TAB
// ─────────────────────────────────────────────────────────────
function SummaryTab({ exec, report, docs }) {
  const statCards = [
    { label: 'Documents Analyzed', value: exec.total_documents, color: '#1a56db', bg: '#eff6ff' },
    { label: 'Vendors Identified', value: exec.total_vendors, color: '#0e9f6e', bg: '#f0fdf4' },
    { label: 'Issues Found', value: exec.total_discrepancies, color: exec.high_severity_issues > 0 ? '#e02424' : '#d97706', bg: exec.high_severity_issues > 0 ? '#fef2f2' : '#fffbeb' },
    { label: 'Optimisation Opportunities', value: exec.cost_optimisation_opportunities, color: '#7c3aed', bg: '#f5f3ff' },
  ]

  return (
    <div className={styles.tabContent}>
      <div className={styles.statGrid}>
        {statCards.map(s => (
          <div key={s.label} className={styles.statCard} style={{ background: s.bg, borderColor: s.color + '33' }}>
            <div className={styles.statValue} style={{ color: s.color }}>{s.value ?? '—'}</div>
            <div className={styles.statLabel}>{s.label}</div>
          </div>
        ))}
      </div>

      <Section title="Overall Recommendation">
        <div className={styles.recommendation}>
          {exec.overall_recommendation || 'No recommendation generated.'}
        </div>
      </Section>

      {exec.best_commercial_offer && (
        <Section title="Best Commercial Offer">
          <div className={styles.highlightBox}>
            🏆 <strong>{exec.best_commercial_offer}</strong> offers the best commercial terms
          </div>
        </Section>
      )}

      <Section title="Documents Processed">
        <div className={styles.docGrid}>
          {docs.map((d, i) => (
            <div key={i} className={styles.docCard}>
              <div className={styles.docIcon}>{getDocTypeIcon(d.document_type)}</div>
              <div>
                <div className={styles.docFilename}>{d.filename}</div>
                <div className={styles.docType}>{formatDocType(d.document_type)}</div>
                {d.vendor_name && <div className={styles.docVendor}>Vendor: {d.vendor_name}</div>}
                {d.total_value && <div className={styles.docValue}>{d.currency} {d.total_value}</div>}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <div className={styles.metaBar}>
        <span>Model: {report.metadata?.model_used}</span>
        <span>Search: {report.metadata?.search_grounding}</span>
        <span>Session: {report.report_id}</span>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// EXTRACTION TAB
// ─────────────────────────────────────────────────────────────
function ExtractionTab({ docs }) {
  const [openDoc, setOpenDoc] = useState(0)

  return (
    <div className={styles.tabContent}>
      <div className={styles.docTabs}>
        {docs.map((d, i) => (
          <button
            key={i}
            className={`${styles.docTab} ${openDoc === i ? styles.activeDocTab : ''}`}
            onClick={() => setOpenDoc(i)}
          >
            {d.vendor_name || d.filename}
          </button>
        ))}
      </div>

      {docs[openDoc] && (() => {
        const d = docs[openDoc]
        return (
          <div>
            <div className={styles.extractHeader}>
              <div>
                <div className={styles.extractTitle}>{d.filename}</div>
                <div className={styles.extractMeta}>
                  {formatDocType(d.document_type)}
                  {d.document_date && ` · ${d.document_date}`}
                  {d.project_name && ` · ${d.project_name}`}
                </div>
              </div>
              {d.total_value && (
                <div className={styles.extractTotal}>
                  {d.currency} {d.total_value}
                </div>
              )}
            </div>

            {d.summary && (
              <div className={styles.docSummary}>{d.summary}</div>
            )}

            {d.commercial_terms && Object.keys(d.commercial_terms).length > 0 && (
              <Section title="Commercial Terms">
                <div className={styles.termsGrid}>
                  {Object.entries(d.commercial_terms).map(([k, v]) => v && (
                    <div key={k} className={styles.termItem}>
                      <div className={styles.termKey}>{formatKey(k)}</div>
                      <div className={styles.termVal}>{v}</div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {d.line_items?.length > 0 && (
              <Section title={`Line Items (${d.line_items.length})`}>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Description</th>
                        <th>Qty</th>
                        <th>Unit</th>
                        <th>Unit Price</th>
                        <th>Total</th>
                        <th>Make/Brand</th>
                        <th>Tech Specs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.line_items.map((item, j) => (
                        <tr key={j}>
                          <td>{item.item_no || j + 1}</td>
                          <td>{item.description || '—'}</td>
                          <td>{item.quantity ?? '—'}</td>
                          <td>{item.unit || '—'}</td>
                          <td>{item.unit_price ?? '—'}</td>
                          <td>{item.total_price ?? '—'}</td>
                          <td>{item.make_or_brand || '—'}</td>
                          <td className={styles.specCell}>{item.technical_specs || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
            )}
          </div>
        )
      })()}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// COMPARISON TAB
// ─────────────────────────────────────────────────────────────
function ComparisonTab({ analysis }) {
  const vc = analysis.vendor_comparison || {}
  const te = analysis.technical_evaluation || {}
  const ce = analysis.commercial_evaluation || {}
  const rows = vc.comparison_table || []

  return (
    <div className={styles.tabContent}>
      {vc.summary && (
        <Section title="Comparison Summary">
          <p className={styles.text}>{vc.summary}</p>
        </Section>
      )}

      {ce.total_values?.length > 0 && (
        <Section title="Total Commercial Values">
          <div className={styles.commercialGrid}>
            {ce.total_values.map((v, i) => (
              <div key={i} className={`${styles.commercialCard} ${v.vendor === ce.best_commercial_offer ? styles.bestCard : ''}`}>
                {v.vendor === ce.best_commercial_offer && <div className={styles.bestBadge}>Best Value</div>}
                <div className={styles.commercialVendor}>{v.vendor}</div>
                <div className={styles.commercialValue}>{v.currency} {v.total ?? 'N/A'}</div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {rows.length > 0 && (
        <Section title="Item-by-Item Comparison">
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Vendor</th>
                  <th>Unit Price</th>
                  <th>Total Price</th>
                  <th>Tech Spec</th>
                  <th>Make/Brand</th>
                  <th>Compliance</th>
                  <th>Recommended</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) =>
                  (row.vendors || []).map((v, j) => (
                    <tr key={`${i}-${j}`} className={row.recommended_vendor === v.vendor_name ? styles.recommendedRow : ''}>
                      {j === 0 && (
                        <td rowSpan={row.vendors.length} className={styles.itemCell}>
                          {row.item_description}
                        </td>
                      )}
                      <td><strong>{v.vendor_name}</strong></td>
                      <td>{v.unit_price ?? '—'}</td>
                      <td>{v.total_price ?? '—'}</td>
                      <td className={styles.specCell}>{v.technical_spec || '—'}</td>
                      <td>{v.make_brand || '—'}</td>
                      <td><CompliancePill status={v.compliance} /></td>
                      {j === 0 && (
                        <td rowSpan={row.vendors.length} className={styles.recommendCell}>
                          <div className={styles.recVendor}>✓ {row.recommended_vendor}</div>
                          <div className={styles.recReason}>{row.recommendation_reason}</div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <div className={styles.twoCol}>
        {te.spec_compliance_summary && (
          <Section title="Technical Compliance">
            <p className={styles.text}>{te.spec_compliance_summary}</p>
            {te.technical_risks?.length > 0 && (
              <ul className={styles.list}>
                {te.technical_risks.map((r, i) => <li key={i}>⚠️ {r}</li>)}
              </ul>
            )}
          </Section>
        )}
        {(ce.payment_terms_comparison || ce.delivery_comparison) && (
          <Section title="Terms Comparison">
            {ce.payment_terms_comparison && (
              <div className={styles.termBlock}>
                <div className={styles.termBlockLabel}>Payment Terms</div>
                <p className={styles.text}>{ce.payment_terms_comparison}</p>
              </div>
            )}
            {ce.delivery_comparison && (
              <div className={styles.termBlock}>
                <div className={styles.termBlockLabel}>Delivery</div>
                <p className={styles.text}>{ce.delivery_comparison}</p>
              </div>
            )}
          </Section>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// DISCREPANCIES TAB
// ─────────────────────────────────────────────────────────────
function DiscrepanciesTab({ discrepancies }) {
  if (discrepancies.length === 0) {
    return (
      <div className={styles.tabContent}>
        <div className={styles.emptyState}>✅ No discrepancies detected</div>
      </div>
    )
  }

  const high = discrepancies.filter(d => d.severity === 'high')
  const medium = discrepancies.filter(d => d.severity === 'medium')
  const low = discrepancies.filter(d => d.severity === 'low')

  return (
    <div className={styles.tabContent}>
      <div className={styles.severityBar}>
        {high.length > 0 && <span className={styles.sevHigh}>{high.length} High</span>}
        {medium.length > 0 && <span className={styles.sevMedium}>{medium.length} Medium</span>}
        {low.length > 0 && <span className={styles.sevLow}>{low.length} Low</span>}
      </div>

      {[{ label: '🔴 High Severity', items: high }, { label: '🟡 Medium Severity', items: medium }, { label: '🟢 Low Severity', items: low }]
        .filter(g => g.items.length > 0)
        .map(group => (
          <Section key={group.label} title={group.label}>
            <div className={styles.discrepancyList}>
              {group.items.map((d, i) => (
                <div key={i} className={`${styles.discrepancy} ${styles['disc_' + d.severity]}`}>
                  <div className={styles.discHeader}>
                    <span className={styles.discType}>{formatDiscType(d.type)}</span>
                    <SeverityPill severity={d.severity} />
                  </div>
                  <p className={styles.discDesc}>{d.description}</p>
                  {d.affected_vendors?.length > 0 && (
                    <div className={styles.discMeta}>
                      Vendors: {d.affected_vendors.join(', ')}
                    </div>
                  )}
                  {d.affected_items?.length > 0 && (
                    <div className={styles.discMeta}>
                      Items: {d.affected_items.join(', ')}
                    </div>
                  )}
                  {d.recommendation && (
                    <div className={styles.discRec}>
                      💡 {d.recommendation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Section>
        ))}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// OPTIMISATION TAB
// ─────────────────────────────────────────────────────────────
function OptimisationTab({ optimisation }) {
  if (optimisation.length === 0) {
    return (
      <div className={styles.tabContent}>
        <div className={styles.emptyState}>No cost optimisation opportunities identified</div>
      </div>
    )
  }

  return (
    <div className={styles.tabContent}>
      <div className={styles.optGrid}>
        {optimisation.map((o, i) => (
          <div key={i} className={styles.optCard}>
            <div className={styles.optNum}>#{i + 1}</div>
            <div className={styles.optBody}>
              <div className={styles.optOpportunity}>{o.opportunity}</div>
              {o.potential_saving && (
                <div className={styles.optSaving}>💰 Potential Saving: {o.potential_saving}</div>
              )}
              {o.action && (
                <div className={styles.optAction}>→ {o.action}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// BENCHMARKING TAB
// ─────────────────────────────────────────────────────────────
function BenchmarkingTab({ benchmarks }) {
  const items = benchmarks.benchmarks || []

  return (
    <div className={styles.tabContent}>
      {benchmarks.search_note && (
        <div className={styles.searchNote}>🔍 {benchmarks.search_note}</div>
      )}

      {benchmarks.overall_market_summary && (
        <Section title="Market Overview">
          <p className={styles.text}>{benchmarks.overall_market_summary}</p>
        </Section>
      )}

      {items.length > 0 && (
        <Section title="Product Benchmarks">
          <div className={styles.benchGrid}>
            {items.map((b, i) => (
              <div key={i} className={styles.benchCard}>
                <div className={styles.benchProduct}>{b.product}</div>

                <div className={styles.benchRow}>
                  <span className={styles.benchLabel}>Market Price Range</span>
                  <span className={styles.benchValue}>{b.market_price_range || 'N/A'}</span>
                </div>

                <div className={styles.benchRow}>
                  <span className={styles.benchLabel}>vs. Quoted</span>
                  <PriceCompPill status={b.price_vs_quoted} />
                </div>

                {b.top_suppliers?.length > 0 && (
                  <div className={styles.benchSuppliers}>
                    <div className={styles.benchLabel}>Top Suppliers</div>
                    <div className={styles.supplierList}>
                      {b.top_suppliers.map((s, j) => <span key={j} className={styles.supplierChip}>{s}</span>)}
                    </div>
                  </div>
                )}

                {b.alternatives?.length > 0 && (
                  <div className={styles.benchSuppliers}>
                    <div className={styles.benchLabel}>Alternatives</div>
                    <div className={styles.supplierList}>
                      {b.alternatives.map((a, j) => <span key={j} className={styles.altChip}>{a}</span>)}
                    </div>
                  </div>
                )}

                {b.market_insight && (
                  <div className={styles.benchInsight}>{b.market_insight}</div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// SHARED HELPER COMPONENTS
// ─────────────────────────────────────────────────────────────
function Section({ title, children }) {
  return (
    <div className={styles.section}>
      <div className={styles.sectionTitle}>{title}</div>
      {children}
    </div>
  )
}

function CompliancePill({ status }) {
  const map = {
    compliant: { color: '#0e9f6e', bg: '#f0fdf4', label: '✓ Compliant' },
    partial: { color: '#d97706', bg: '#fffbeb', label: '~ Partial' },
    'non-compliant': { color: '#e02424', bg: '#fef2f2', label: '✕ Non-Compliant' },
    unknown: { color: '#6b7280', bg: '#f3f4f6', label: '? Unknown' },
  }
  const s = map[status] || map.unknown
  return <span style={{ color: s.color, background: s.bg, padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>{s.label}</span>
}

function SeverityPill({ severity }) {
  const map = {
    high: { color: '#e02424', bg: '#fef2f2' },
    medium: { color: '#d97706', bg: '#fffbeb' },
    low: { color: '#0e9f6e', bg: '#f0fdf4' },
  }
  const s = map[severity] || map.low
  return <span style={{ color: s.color, background: s.bg, padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600, textTransform: 'capitalize' }}>{severity}</span>
}

function PriceCompPill({ status }) {
  const map = {
    higher: { color: '#e02424', bg: '#fef2f2', label: '↑ Higher than market' },
    lower: { color: '#0e9f6e', bg: '#f0fdf4', label: '↓ Lower than market' },
    competitive: { color: '#1a56db', bg: '#eff6ff', label: '≈ Competitive' },
    unknown: { color: '#6b7280', bg: '#f3f4f6', label: 'Unknown' },
  }
  const s = map[status] || map.unknown
  return <span style={{ color: s.color, background: s.bg, padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>{s.label}</span>
}

// ─────────────────────────────────────────────────────────────
// UTILS
// ─────────────────────────────────────────────────────────────
function getDocTypeIcon(type) {
  const map = { vendor_quotation: '💼', bill_of_quantities: '📊', technical_specification: '📐', purchase_order: '🛒', mixed: '📂', unknown: '📄' }
  return map[type] || '📄'
}

function formatDocType(type) {
  if (!type) return 'Unknown'
  return type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function formatKey(key) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function formatDiscType(type) {
  if (!type) return 'Issue'
  return type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
