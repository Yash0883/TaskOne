import { useState, useRef } from 'react'
import jsPDF from 'jspdf'
import html2canvas from 'html2canvas'
import styles from './ReportView.module.css'

const TABS = [
  { id: 'summary',       label: '📋 Summary' },
  { id: 'extraction',    label: '📄 Extraction' },
  { id: 'financials',    label: '💰 Financials' },
  { id: 'comparison',    label: '⚖️ Comparison' },
  { id: 'discrepancies', label: '⚠️ Discrepancies' },
  { id: 'optimisation',  label: '💡 Cost Optimisation' },
  { id: 'benchmarking',  label: '🌐 Market Intel' },
]

export default function ReportView({ report, onReset }) {
  const [activeTab, setActiveTab] = useState('summary')
  const [exporting, setExporting] = useState(false)
  const reportRef = useRef(null)

  async function handleExportPDF() {
    setExporting(true)
    try {
      const pdf = new jsPDF('p', 'mm', 'a4')
      const pageWidth  = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const margin = 10
      let firstPage = true

      for (const tab of TABS) {
        setActiveTab(tab.id)
        await new Promise(r => setTimeout(r, 500))

        const el = reportRef.current
        if (!el) continue

        const canvas = await html2canvas(el, {
          scale: 1.5, useCORS: true,
          backgroundColor: '#ffffff', logging: false,
        })

        const imgData  = canvas.toDataURL('image/jpeg', 0.85)
        const imgWidth = pageWidth - margin * 2
        const imgHeight = (canvas.height * imgWidth) / canvas.width

        if (!firstPage) pdf.addPage()
        firstPage = false

        pdf.setFontSize(9)
        pdf.setTextColor(120)
        pdf.text(tab.label.replace(/^[^\w]+/, ''), margin, 7)

        let yPos = 10
        let heightLeft = imgHeight

        pdf.addImage(imgData, 'JPEG', margin, yPos, imgWidth, Math.min(imgHeight, pageHeight - yPos - margin))
        heightLeft -= pageHeight - yPos - margin

        while (heightLeft > 0) {
          pdf.addPage()
          const offset = -(imgHeight - heightLeft)
          pdf.addImage(imgData, 'JPEG', margin, offset + margin, imgWidth, imgHeight)
          heightLeft -= pageHeight - margin * 2
        }
      }

      pdf.save(`intelligence-report-${(report.report_id || '').slice(0, 8)}.pdf`)
      setActiveTab('summary')
    } catch (err) {
      console.error('PDF export failed:', err)
      alert('PDF export failed. Try right-click → Print → Save as PDF.')
    } finally {
      setExporting(false)
    }
  }

  const exec        = report.executive_summary || {}
  const docs        = report.document_extractions || []
  const finCalcs    = report.financial_calculations || []
  const analysis    = report.techno_commercial_analysis || {}
  const discrepancies = report.discrepancies || []
  const optimisation  = report.cost_optimisation || []
  const benchmarks    = report.competitor_benchmarking || {}

  return (
    <div className={styles.wrapper}>
      <div className={styles.topBar}>
        <div className={styles.topLeft}>
          <div className={styles.reportTitle}>Intelligence Report</div>
          <div className={styles.reportMeta}>
            {report.generated_at} · {docs.length} document{docs.length !== 1 ? 's' : ''} · Session {(report.report_id || '').slice(0, 8)}
          </div>
        </div>
        <button className={styles.exportBtn} onClick={handleExportPDF} disabled={exporting}>
          {exporting ? '⏳ Exporting…' : '⬇️ Download PDF'}
        </button>
      </div>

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

      <div ref={reportRef} className={styles.content}>
        {activeTab === 'summary'       && <SummaryTab exec={exec} report={report} docs={docs} finCalcs={finCalcs} />}
        {activeTab === 'extraction'    && <ExtractionTab docs={docs} />}
        {activeTab === 'financials'    && <FinancialsTab finCalcs={finCalcs} docs={docs} analysis={analysis} />}
        {activeTab === 'comparison'    && <ComparisonTab analysis={analysis} />}
        {activeTab === 'discrepancies' && <DiscrepanciesTab discrepancies={discrepancies} />}
        {activeTab === 'optimisation'  && <OptimisationTab optimisation={optimisation} />}
        {activeTab === 'benchmarking'  && <BenchmarkingTab benchmarks={benchmarks} />}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// SUMMARY TAB
// ─────────────────────────────────────────────────────────────
function SummaryTab({ exec, report, docs, finCalcs }) {
  const complianceMap = exec.vendor_compliance || {}
  const allFin = finCalcs.flatMap(fc => fc.vendor_financials || [])
  const completeFin = allFin.filter(f => f.total_with_gst != null)

  const statCards = [
    { label: 'Documents',    value: exec.total_documents,    color: '#1a56db', bg: '#eff6ff' },
    { label: 'Vendors',      value: exec.total_vendors,      color: '#0e9f6e', bg: '#f0fdf4' },
    { label: 'Issues Found', value: exec.total_discrepancies,
      color: exec.high_severity_issues > 0 ? '#e02424' : '#d97706',
      bg:    exec.high_severity_issues > 0 ? '#fef2f2' : '#fffbeb' },
    { label: 'Optimisations', value: exec.cost_optimisation_opportunities, color: '#7c3aed', bg: '#f5f3ff' },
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

      {/* Compliance-aware vendor summary — never calls non-compliant vendor "best value" */}
      {completeFin.length > 0 && (
        <Section title="Vendor Summary">
          <div className={styles.commercialGrid}>
            {completeFin.map((f, i) => {
              const compliance = complianceMap[f.vendor_name] || 'not_evaluated'
              const isNonCompliant = compliance === 'non_compliant'
              const isRecommended  = f.vendor_name === exec.recommended_vendor
              return (
                <div key={i} className={`${styles.commercialCard} ${isRecommended ? styles.bestCard : ''} ${isNonCompliant ? styles.nonCompliantCard : ''}`}>
                  {isRecommended && <div className={styles.bestBadge}>✓ Recommended</div>}
                  {isNonCompliant && <div className={styles.nonCompliantBadge}>✕ Non-Compliant</div>}
                  <div className={styles.commercialVendor}>{f.vendor_name}</div>
                  <div className={styles.commercialValue}>
                    ₹{Number(f.total_with_gst).toLocaleString('en-IN')}
                  </div>
                  <div className={styles.commercialSub}>incl. GST</div>
                  <div className={styles.complianceChip} style={complianceStyle(compliance)}>
                    {complianceLabel(compliance)}
                  </div>
                  {!f.total_complete && (
                    <div className={styles.incompleteNote}>⚠ Partial — {f.incomplete_reason}</div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Price difference note — never called a saving when non-compliant is cheaper */}
          {exec.price_difference_note && (
            <div className={exec.cheapest_is_non_compliant ? styles.priceDiffWarning : styles.priceDiffSaving}>
              {exec.cheapest_is_non_compliant ? '⚠️ ' : '💰 '}
              {exec.price_difference_note}
            </div>
          )}

          {/* Negotiation opportunity flag */}
          {exec.negotiation_opportunity && (
            <div className={styles.negotiationNote}>
              💡 <strong>Negotiation opportunity:</strong> Use {exec.cheapest_vendor}'s quotation
              (₹{Number(exec.price_difference).toLocaleString('en-IN')} lower) as commercial leverage
              when negotiating with {exec.recommended_vendor}, without compromising technical requirements.
            </div>
          )}
        </Section>
      )}

      <Section title="Overall Recommendation">
        <div className={styles.recommendation}>
          {exec.overall_recommendation || 'No recommendation generated.'}
        </div>
      </Section>

      <Section title="Documents Processed">
        <div className={styles.docGrid}>
          {docs.map((d, i) => (
            <div key={i} className={styles.docCard}>
              <div className={styles.docIcon}>{getDocTypeIcon(d.document_type)}</div>
              <div>
                <div className={styles.docFilename}>{d.filename}</div>
                <div className={styles.docType}>{formatDocType(d.document_type)}</div>
                {d.vendors?.map((v, j) => (
                  <div key={j} className={styles.docVendor}>
                    {v.vendor_name}
                    {v.total_with_tax ? ` · ₹${Number(v.total_with_tax).toLocaleString('en-IN')}` : ''}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <div className={styles.metaBar}>
        <span>Model: {report.metadata?.model_used}</span>
        <span>Search: {report.metadata?.search_grounding ? 'Google Search grounding active' : 'Training data only'}</span>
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

  const allVendors = docs.flatMap(d => (d.vendors || []).map(v => ({ ...v, _filename: d.filename, _currency: d.currency })))
  const [openVendor, setOpenVendor] = useState(0)

  return (
    <div className={styles.tabContent}>
      <div className={styles.docTabs}>
        {allVendors.map((v, i) => (
          <button
            key={i}
            className={`${styles.docTab} ${openVendor === i ? styles.activeDocTab : ''}`}
            onClick={() => setOpenVendor(i)}
          >
            {v.vendor_name || v._filename}
          </button>
        ))}
      </div>

      {allVendors[openVendor] && (() => {
        const v = allVendors[openVendor]
        const charges = v.additional_charges || {}
        const tax = v.tax || {}
        return (
          <div>
            <div className={styles.extractHeader}>
              <div>
                <div className={styles.extractTitle}>{v.vendor_name || '—'}</div>
                <div className={styles.extractMeta}>From: {v._filename}</div>
              </div>
              {v.total_with_tax && (
                <div className={styles.extractTotal}>{v._currency} {Number(v.total_with_tax).toLocaleString('en-IN')}</div>
              )}
            </div>

            {v.technical_summary && (
              <div className={styles.docSummary}>{v.technical_summary}</div>
            )}

            {/* Commercial terms */}
            {v.commercial_terms && Object.values(v.commercial_terms).some(Boolean) && (
              <Section title="Commercial Terms">
                <div className={styles.termsGrid}>
                  {Object.entries(v.commercial_terms).map(([k, val]) => val && (
                    <div key={k} className={styles.termItem}>
                      <div className={styles.termKey}>{formatKey(k)}</div>
                      <div className={styles.termVal}>{val}</div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* Additional charges */}
            {(charges.installation != null || charges.installation_included != null ||
              charges.freight != null || charges.freight_included != null ||
              (charges.other_charges || []).length > 0) && (
              <Section title="Additional Charges">
                <div className={styles.termsGrid}>
                  <div className={styles.termItem}>
                    <div className={styles.termKey}>Installation</div>
                    <div className={styles.termVal}>
                      {charges.installation_included === true ? '✓ Included'
                        : charges.installation != null ? `₹${Number(charges.installation).toLocaleString('en-IN')}`
                        : 'Not specified'}
                    </div>
                    {charges.installation_source && (
                      <div className={styles.sourceSnippet}>"{charges.installation_source}"</div>
                    )}
                  </div>
                  <div className={styles.termItem}>
                    <div className={styles.termKey}>Freight</div>
                    <div className={styles.termVal}>
                      {charges.freight_included === true ? '✓ Included'
                        : charges.freight != null ? `₹${Number(charges.freight).toLocaleString('en-IN')}`
                        : 'Not specified'}
                    </div>
                    {charges.freight_source && (
                      <div className={styles.sourceSnippet}>"{charges.freight_source}"</div>
                    )}
                  </div>
                  {(charges.other_charges || []).map((oc, i) => (
                    <div key={i} className={styles.termItem}>
                      <div className={styles.termKey}>{oc.name}</div>
                      <div className={styles.termVal}>{oc.amount != null ? `₹${Number(oc.amount).toLocaleString('en-IN')}` : 'N/A'}</div>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* Tax */}
            {(tax.gst_percentage != null || tax.gst_amount != null) && (
              <Section title="Tax">
                <div className={styles.termsGrid}>
                  {tax.gst_percentage != null && (
                    <div className={styles.termItem}>
                      <div className={styles.termKey}>GST Rate</div>
                      <div className={styles.termVal}>{tax.gst_percentage}%</div>
                      {tax.tax_source && <div className={styles.sourceSnippet}>"{tax.tax_source}"</div>}
                    </div>
                  )}
                  {tax.gst_amount != null && (
                    <div className={styles.termItem}>
                      <div className={styles.termKey}>GST Amount</div>
                      <div className={styles.termVal}>₹{Number(tax.gst_amount).toLocaleString('en-IN')}</div>
                    </div>
                  )}
                </div>
              </Section>
            )}

            {/* Line items */}
            {v.line_items?.length > 0 && (
              <Section title={`Line Items (${v.line_items.length})`}>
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
                        <th>Make / Brand</th>
                        <th>Tech Specs</th>
                        <th>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {v.line_items.map((item, j) => (
                        <tr key={j}>
                          <td>{item.item_no || j + 1}</td>
                          <td>{item.description || '—'}</td>
                          <td>{item.quantity ?? '—'}</td>
                          <td>{item.unit || '—'}</td>
                          <td>{item.unit_price != null ? `₹${Number(item.unit_price).toLocaleString('en-IN')}` : '—'}</td>
                          <td>
                            {item.total_price != null
                              ? `₹${Number(item.total_price).toLocaleString('en-IN')}`
                              : item._calculated_total != null
                              ? <span className={styles.calcNote}>₹{Number(item._calculated_total).toLocaleString('en-IN')} *</span>
                              : '—'}
                          </td>
                          <td>{item.make_or_brand || '—'}</td>
                          <td className={styles.specCell}>{item.technical_specs || '—'}</td>
                          <td className={styles.sourceCell}>{item.source_text ? `"${item.source_text}"` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className={styles.tableNote}>* Calculated: quantity × unit price</div>
              </Section>
            )}
          </div>
        )
      })()}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// FINANCIALS TAB — deterministic calculations, compliance-aware
// ─────────────────────────────────────────────────────────────
function FinancialsTab({ finCalcs, docs, analysis }) {
  const allFin = finCalcs.flatMap((fc) => (fc.vendor_financials || []).map(f => ({
    ...f, currency: fc.currency || 'INR', filename: fc.filename,
  })))

  const verdict  = analysis.commercial_verdict || {}
  const compMap  = analysis.vendor_compliance  || {}
  const aiFin    = analysis.financial_summary  || []

  if (allFin.length === 0) return (
    <div className={styles.tabContent}>
      <div className={styles.emptyState}>No financial data could be extracted.</div>
    </div>
  )

  const isNonCompliantCheaper = verdict.cheapest_is_non_compliant

  return (
    <div className={styles.tabContent}>

      {/* Price difference banner — compliance-gated */}
      {verdict.price_difference != null && (
        <div className={isNonCompliantCheaper ? styles.priceDiffWarning : styles.priceDiffSaving}>
          {isNonCompliantCheaper ? '⚠️ ' : '💰 '}
          {verdict.price_difference_note}
        </div>
      )}

      {/* Negotiation note — only shown when cheapest is non-compliant */}
      {verdict.negotiation_opportunity && (
        <div className={styles.negotiationNote}>
          💡 <strong>Negotiation opportunity:</strong> {verdict.cheapest_overall} is ₹{Number(verdict.price_difference).toLocaleString('en-IN')} cheaper but technically non-compliant.
          Use this quotation as commercial leverage when negotiating with {verdict.best_compliant_vendor}.
          Do not select a non-compliant vendor to achieve this saving.
        </div>
      )}

      <Section title="Vendor-wise Cost Breakdown (Python-calculated)">
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Compliance</th>
                <th>Line Items</th>
                <th>Installation</th>
                <th>Freight</th>
                <th>Subtotal (Pre-tax)</th>
                <th>GST %</th>
                <th>GST Amount</th>
                <th>Total incl. GST</th>
                <th>Complete?</th>
              </tr>
            </thead>
            <tbody>
              {allFin.map((f, i) => {
                const compliance    = compMap[f.vendor_name] || 'not_evaluated'
                const isNonComp     = compliance === 'non_compliant'
                const isRecommended = f.vendor_name === verdict.best_compliant_vendor
                return (
                  <tr key={i} className={isRecommended ? styles.recommendedRow : isNonComp ? styles.nonCompliantRow : ''}>
                    <td><strong>{f.vendor_name}</strong></td>
                    <td><span style={complianceStyle(compliance)}>{complianceLabel(compliance)}</span></td>
                    <td>{fmt(f.line_items_total, f.line_items_total_complete)}</td>
                    <td>{fmtCharge(f.installation_cost, f.installation_included)}</td>
                    <td>{fmtCharge(f.freight_cost, f.freight_included)}</td>
                    <td>{fmt(f.subtotal_pretax, f.subtotal_complete)}</td>
                    <td>{f.gst_percentage != null ? `${f.gst_percentage}%` : '—'}</td>
                    <td>{fmt(f.gst_amount)}</td>
                    <td className={f.total_with_gst != null ? styles.totalCell : ''}>
                      {f.total_with_gst != null ? `₹${Number(f.total_with_gst).toLocaleString('en-IN')}` : '—'}
                    </td>
                    <td>
                      {f.total_complete
                        ? <span className={styles.pillGreen}>✓ Complete</span>
                        : <span className={styles.pillOrange}>⚠ Partial</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className={styles.tableNote}>
          All totals calculated by Python arithmetic from extracted prices. GST applied on subtotal.
          Non-compliant vendor totals are shown for reference only and must not be used as the basis for award.
        </div>
      </Section>

      {allFin.some(f => !f.total_complete) && (
        <Section title="Incomplete Total Explanations">
          {allFin.filter(f => !f.total_complete && f.incomplete_reason).map((f, i) => (
            <div key={i} className={styles.incompleteCard}>
              <strong>{f.vendor_name}:</strong> {f.incomplete_reason}
            </div>
          ))}
        </Section>
      )}

      {aiFin.length > 0 && aiFin.some(f => f.savings_calculation) && (
        <Section title="Savings Analysis">
          {aiFin.filter(f => f.savings_calculation).map((f, i) => (
            <div key={i} className={styles.savingsCard}>
              <strong>{f.vendor_name}</strong>
              <div className={styles.savingsCalcDetail}>{f.savings_calculation}</div>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}

function fmt(val, complete = true) {
  if (val == null) return '—'
  const formatted = `₹${Number(val).toLocaleString('en-IN')}`
  return complete === false ? `${formatted} *` : formatted
}

function fmtCharge(cost, included) {
  if (included === true) return <span className={styles.pillGreen}>Included</span>
  if (cost != null) return `₹${Number(cost).toLocaleString('en-IN')}`
  if (included === false) return <span className={styles.pillOrange}>Extra</span>
  return <span className={styles.pillGray}>Not specified</span>
}

// ─────────────────────────────────────────────────────────────
// COMPARISON TAB
// ─────────────────────────────────────────────────────────────
function ComparisonTab({ analysis }) {
  const vc   = analysis.vendor_comparison || {}
  const te   = analysis.technical_evaluation || {}
  const ce   = analysis.commercial_evaluation || {}
  const rows = vc.comparison_table || []

  return (
    <div className={styles.tabContent}>
      {vc.summary && (
        <Section title="Comparison Summary">
          <p className={styles.text}>{vc.summary}</p>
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
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th>Total</th>
                  <th>Tech Spec</th>
                  <th>Make / Brand</th>
                  <th>Compliance</th>
                  <th>Compliance Reason</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) =>
                  (row.vendors || []).map((v, j) => (
                    <tr key={`${i}-${j}`} className={row.recommended_vendor === v.vendor_name ? styles.recommendedRow : ''}>
                      {j === 0 && (
                        <td rowSpan={(row.vendors || []).length} className={styles.itemCell}>
                          <div>{row.item_description}</div>
                          {row.recommended_vendor && (
                            <div className={styles.recVendorInline}>✓ {row.recommended_vendor}</div>
                          )}
                          {row.recommendation_reason && (
                            <div className={styles.recReason}>{row.recommendation_reason}</div>
                          )}
                        </td>
                      )}
                      <td><strong>{v.vendor_name}</strong></td>
                      <td>{v.quantity ?? '—'} {v.unit || ''}</td>
                      <td>{v.unit_price != null ? `₹${Number(v.unit_price).toLocaleString('en-IN')}` : '—'}</td>
                      <td>{v.total_price != null ? `₹${Number(v.total_price).toLocaleString('en-IN')}` : '—'}</td>
                      <td className={styles.specCell}>{v.technical_spec || '—'}</td>
                      <td>{v.make_brand || '—'}</td>
                      <td><CompliancePill status={v.compliance} /></td>
                      <td className={styles.specCell}>{v.compliance_reason || '—'}</td>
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
            {te.unverified_claims?.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className={styles.sectionTitle} style={{ fontSize: 13 }}>Claims Needing Verification</div>
                <ul className={styles.list}>
                  {te.unverified_claims.map((c, i) => <li key={i}>🔍 {c}</li>)}
                </ul>
              </div>
            )}
          </Section>
        )}

        {(ce.payment_terms_comparison || ce.delivery_comparison || ce.warranty_comparison) && (
          <Section title="Terms Comparison">
            {[['Payment Terms', ce.payment_terms_comparison], ['Delivery', ce.delivery_comparison], ['Warranty', ce.warranty_comparison]]
              .filter(([, v]) => v)
              .map(([label, val]) => (
                <div key={label} className={styles.termBlock}>
                  <div className={styles.termBlockLabel}>{label}</div>
                  <p className={styles.text}>{val}</p>
                </div>
              ))}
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
  if (discrepancies.length === 0) return (
    <div className={styles.tabContent}>
      <div className={styles.emptyState}>✅ No discrepancies detected</div>
    </div>
  )

  const groups = [
    { label: '🔴 High Severity', items: discrepancies.filter(d => d.severity === 'high') },
    { label: '🟡 Medium Severity', items: discrepancies.filter(d => d.severity === 'medium') },
    { label: '🟢 Low Severity', items: discrepancies.filter(d => d.severity === 'low') },
  ].filter(g => g.items.length > 0)

  return (
    <div className={styles.tabContent}>
      <div className={styles.severityBar}>
        {discrepancies.filter(d => d.severity === 'high').length > 0 && (
          <span className={styles.sevHigh}>{discrepancies.filter(d => d.severity === 'high').length} High</span>
        )}
        {discrepancies.filter(d => d.severity === 'medium').length > 0 && (
          <span className={styles.sevMedium}>{discrepancies.filter(d => d.severity === 'medium').length} Medium</span>
        )}
        {discrepancies.filter(d => d.severity === 'low').length > 0 && (
          <span className={styles.sevLow}>{discrepancies.filter(d => d.severity === 'low').length} Low</span>
        )}
      </div>

      {groups.map(group => (
        <Section key={group.label} title={group.label}>
          <div className={styles.discrepancyList}>
            {group.items.map((d, i) => (
              <div key={i} className={`${styles.discrepancy} ${styles['disc_' + d.severity]}`}>
                <div className={styles.discHeader}>
                  <span className={styles.discType}>{formatDiscType(d.type)}</span>
                  <SeverityPill severity={d.severity} />
                </div>
                <p className={styles.discDesc}>{d.description}</p>
                {d.evidence && (
                  <div className={styles.sourceSnippet} style={{ margin: '6px 0' }}>
                    Evidence: "{d.evidence}"
                  </div>
                )}
                {d.affected_vendors?.length > 0 && (
                  <div className={styles.discMeta}>Vendors: {d.affected_vendors.join(', ')}</div>
                )}
                {d.affected_items?.length > 0 && (
                  <div className={styles.discMeta}>Items: {d.affected_items.join(', ')}</div>
                )}
                {d.recommendation && (
                  <div className={styles.discRec}>💡 {d.recommendation}</div>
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
  if (optimisation.length === 0) return (
    <div className={styles.tabContent}>
      <div className={styles.emptyState}>No cost optimisation opportunities identified.</div>
    </div>
  )

  return (
    <div className={styles.tabContent}>
      <div className={styles.optGrid}>
        {optimisation.map((o, i) => (
          <div key={i} className={styles.optCard}>
            <div className={styles.optNum}>#{i + 1}</div>
            <div className={styles.optBody}>
              <div className={styles.optOpportunity}>{o.opportunity}</div>
              {o.potential_saving && (
                <div className={styles.optSaving}>💰 {o.potential_saving}</div>
              )}
              {o.action && <div className={styles.optAction}>→ {o.action}</div>}
              {o.based_on && <div className={styles.optSource}>Source: {o.based_on}</div>}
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
      {benchmarks.data_reliability_note && (
        <div className={benchmarks.search_grounding_used ? styles.searchNoteGood : styles.searchNoteWarn}>
          {benchmarks.search_grounding_used ? '🔍 ' : '⚠️ '}
          {benchmarks.data_reliability_note}
        </div>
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
                  <span className={styles.benchLabel}>Data Source</span>
                  <DataSourcePill source={b.price_data_source} />
                </div>

                <div className={styles.benchRow}>
                  <span className={styles.benchLabel}>vs. Quoted</span>
                  <PriceCompPill status={b.price_vs_quoted} />
                </div>

                {b.price_vs_quoted_reasoning && (
                  <div className={styles.benchInsight} style={{ marginTop: 4, fontStyle: 'italic' }}>
                    {b.price_vs_quoted_reasoning}
                  </div>
                )}

                {b.top_suppliers?.length > 0 && (
                  <div className={styles.benchSuppliers}>
                    <div className={styles.benchLabel}>Suppliers Found</div>
                    <div className={styles.supplierList}>
                      {b.top_suppliers.map((s, j) => (
                        <span key={j} className={styles.supplierChip} title={s.source || ''}>
                          {typeof s === 'string' ? s : s.name}
                          {s.source && s.source !== 'training_data' && ' 🔗'}
                        </span>
                      ))}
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

                {b.search_date && (
                  <div className={styles.benchDate}>As of: {b.search_date}</div>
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
    compliant:          { color: '#0e9f6e', bg: '#f0fdf4', label: '✓ Compliant' },
    non_compliant:      { color: '#e02424', bg: '#fef2f2', label: '✕ Non-Compliant' },
    'non-compliant':    { color: '#e02424', bg: '#fef2f2', label: '✕ Non-Compliant' },
    not_specified:      { color: '#6b7280', bg: '#f3f4f6', label: '— Not Specified' },
    needs_verification: { color: '#d97706', bg: '#fffbeb', label: '? Needs Verification' },
    partial:            { color: '#d97706', bg: '#fffbeb', label: '~ Partial' },
    unknown:            { color: '#6b7280', bg: '#f3f4f6', label: '? Unknown' },
  }
  const s = map[status] || map.unknown
  return (
    <span style={{ color: s.color, background: s.bg, padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' }}>
      {s.label}
    </span>
  )
}

function SeverityPill({ severity }) {
  const map = {
    high:   { color: '#e02424', bg: '#fef2f2' },
    medium: { color: '#d97706', bg: '#fffbeb' },
    low:    { color: '#0e9f6e', bg: '#f0fdf4' },
  }
  const s = map[severity] || map.low
  return (
    <span style={{ color: s.color, background: s.bg, padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600, textTransform: 'capitalize' }}>
      {severity}
    </span>
  )
}

function PriceCompPill({ status }) {
  const map = {
    higher:      { color: '#e02424', bg: '#fef2f2', label: '↑ Higher than market' },
    lower:       { color: '#0e9f6e', bg: '#f0fdf4', label: '↓ Lower than market' },
    competitive: { color: '#1a56db', bg: '#eff6ff', label: '≈ Competitive' },
    unknown:     { color: '#6b7280', bg: '#f3f4f6', label: '? Unknown' },
  }
  const s = map[status] || map.unknown
  return (
    <span style={{ color: s.color, background: s.bg, padding: '2px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>
      {s.label}
    </span>
  )
}

function DataSourcePill({ source }) {
  if (source === 'verified_search')
    return <span style={{ color: '#0e9f6e', background: '#f0fdf4', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>✓ Live Search</span>
  if (source === 'training_data_estimate')
    return <span style={{ color: '#d97706', background: '#fffbeb', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>⚠ Training Data</span>
  return <span style={{ color: '#6b7280', background: '#f3f4f6', padding: '2px 8px', borderRadius: '12px', fontSize: '11px', fontWeight: 600 }}>? Unknown</span>
}

// ─────────────────────────────────────────────────────────────
// UTILS
// ─────────────────────────────────────────────────────────────
function complianceStyle(status) {
  const map = {
    compliant:          { color: '#0e9f6e', background: '#f0fdf4', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' },
    non_compliant:      { color: '#e02424', background: '#fef2f2', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' },
    needs_verification: { color: '#d97706', background: '#fffbeb', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' },
    not_evaluated:      { color: '#6b7280', background: '#f3f4f6', padding: '2px 8px', borderRadius: '10px', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' },
  }
  return map[status] || map.not_evaluated
}

function complianceLabel(status) {
  const map = {
    compliant:          '✓ Compliant',
    non_compliant:      '✕ Non-Compliant',
    needs_verification: '? Needs Verification',
    not_evaluated:      '— Not Evaluated',
  }
  return map[status] || status
}
function getDocTypeIcon(type) {
  const map = { vendor_quotation: '💼', bill_of_quantities: '📊', technical_specification: '📐', purchase_order: '🛒', mixed: '📂', unknown: '📄' }
  return map[type] || '📄'
}
function formatDocType(t) {
  if (!t) return 'Unknown'
  return t.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
function formatKey(k) {
  return k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
function formatDiscType(t) {
  if (!t) return 'Issue'
  return t.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}
