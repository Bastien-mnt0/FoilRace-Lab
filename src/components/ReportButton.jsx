import { useState } from 'react'
import { notify } from '../lib/notify.js'

const fileName = (name) =>
  `rapport-${name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'course'}.pdf`

export default function ReportButton({ race, result }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      const [pdf, { buildReport }] = await Promise.all([
        import('pdf-lib'),
        import('../lib/report.js'),
      ])
      const bytes = await buildReport(pdf, race, result)
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
      const link = Object.assign(document.createElement('a'), { href: url, download: fileName(race.name) })
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      notify(`Rapport PDF créé : ${fileName(race.name)}. Il contient le nom, les notes, le tracé et les statistiques de la régate : partagez-le avec prudence.`, 'success', 9000)
    } catch (failure) {
      console.error(failure)
      setError('La création du PDF a échoué.')
      notify('La création du PDF a échoué.', 'error')
    }
    setBusy(false)
  }

  return (
    <>
      <button className="primary" disabled={busy} onClick={download}>
        {busy ? 'Création…' : 'Rapport PDF'}
      </button>
      {error && <span className="notice" role="alert">{error}</span>}
    </>
  )
}
