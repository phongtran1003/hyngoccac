import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

type AuthInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
  hint?: string
  leadingIcon?: ReactNode
  trailingElement?: ReactNode
  ref?: Ref<HTMLInputElement>
}

function AuthInput({
  label,
  error,
  hint,
  leadingIcon,
  trailingElement,
  id,
  ref,
  ...inputProps
}: AuthInputProps) {
  const inputId = id ?? inputProps.name
  const messageId = `${inputId}-message`

  return (
    <div className="auth-field">
      <label className="auth-label" htmlFor={inputId}>
        {label}
      </label>
      <div className={`auth-input-wrap${error ? ' has-error' : ''}`}>
        {leadingIcon && <span className="auth-input-icon">{leadingIcon}</span>}
        <input
          {...inputProps}
          id={inputId}
          ref={ref}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? messageId : undefined}
          className={`auth-input${leadingIcon ? ' has-leading-icon' : ''}${trailingElement ? ' has-trailing-element' : ''}`}
        />
        {trailingElement && <span className="auth-input-trailing">{trailingElement}</span>}
      </div>
      {(error || hint) && (
        <p id={messageId} className={error ? 'auth-error' : 'auth-hint'}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

export default AuthInput
