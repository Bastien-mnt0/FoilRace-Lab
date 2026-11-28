import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getDialog, subscribe } from '../lib/dialog.js'

function Dialog({ dialog }) {
  const [text, setText] = useState(dialog.value ?? '')
  const input = useRef(null)
  const isText = dialog.kind === 'text'
  const cancelValue = isText ? null : false

  useEffect(() => {
    const previous = document.activeElement
    if (isText) {
      input.current?.focus()
      input.current?.select()
    }
    const onKey = (event) => {
      if (event.key === 'Escape') dialog.resolve(cancelValue)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [dialog, isText, cancelValue])

  const submit = (event) => {
    event.preventDefault()
    if (isText) {
      const value = text.trim().slice(0, dialog.maxLength)
      dialog.resolve(value || null)
    } else {
      dialog.resolve(true)
    }
  }

  return (
    <div className="scrim" onMouseDown={(event) => event.target === event.currentTarget && dialog.resolve(cancelValue)}>
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onSubmit={submit}>
        <h2 id="dialog-title">{dialog.title}</h2>
        {isText ? (
          <label className="field">
            <span>{dialog.label}</span>
            <input
              ref={input}
              value={text}
              maxLength={dialog.maxLength}
              onChange={(event) => setText(event.target.value)}
              autoComplete="off"
              enterKeyHint="done"
            />
          </label>
        ) : (
          <p className="dialog-message">{dialog.message}</p>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={() => dialog.resolve(cancelValue)}>
            {isText ? 'Annuler' : dialog.cancel}
          </button>
          <button type="submit" className={dialog.danger ? 'danger-solid' : 'primary'} autoFocus={!isText} disabled={isText && !text.trim()}>
            {dialog.confirm}
          </button>
        </div>
      </form>
    </div>
  )
}

export default function Dialogs() {
  const dialog = useSyncExternalStore(subscribe, getDialog)
  return dialog ? <Dialog key={dialog.title + dialog.kind} dialog={dialog} /> : null
}
