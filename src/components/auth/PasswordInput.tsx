import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import type { ChangeEvent, FocusEvent, Ref } from 'react'
import AuthInput from './AuthInput'

type PasswordInputProps = {
  label: string
  name: string
  placeholder: string
  error?: string
  autoComplete: 'current-password' | 'new-password'
  hint?: string
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
  ref?: Ref<HTMLInputElement>
}

function PasswordInput({
  label,
  name,
  placeholder,
  error,
  autoComplete,
  hint,
  onBlur,
  onChange,
  ref,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false)

  return (
    <AuthInput
      label={label}
      name={name}
      type={visible ? 'text' : 'password'}
      placeholder={placeholder}
      autoComplete={autoComplete}
      error={error}
      hint={hint}
      onBlur={onBlur}
      onChange={onChange}
      ref={ref}
      leadingIcon={<LockKeyhole size={17} strokeWidth={1.8} />}
      trailingElement={
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      }
    />
  )
}

export default PasswordInput
