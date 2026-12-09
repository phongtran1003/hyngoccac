import type { HTMLAttributes } from 'react'

interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  name: string
  src?: string
  size?: 'sm' | 'md' | 'lg'
}

function Avatar({ name, src, size = 'md', className = '', ...props }: AvatarProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

  return (
    <span className={`avatar avatar-${size} ${className}`} aria-label={name} {...props}>
      {src ? <img src={src} alt="" /> : initials || '?'}
    </span>
  )
}

export default Avatar
