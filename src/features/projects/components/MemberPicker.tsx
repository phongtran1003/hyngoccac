import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Artist } from '../../../dashboard/types'
import Avatar from '../../../components/shared/Avatar'

interface MemberPickerProps {
  members: Pick<Artist, 'id' | 'stageName' | 'status' | 'username' | 'avatarUrl'>[]
  noun?: 'artist' | 'member'
  value: string[]
  onChange: (memberIds: string[]) => void
  error?: string
}

function MemberPicker({ members, noun = 'member', value, onChange, error }: MemberPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const pickerRef = useRef<HTMLDivElement>(null)
  const selectedMembers = members.filter((member) => value.includes(member.id))
  const availableMembers = members.filter((member) => member.status === 'active')
  const filteredMembers = availableMembers.filter((member) =>
    `${member.stageName} ${member.username}`.toLowerCase().includes(search.toLowerCase()),
  )
  const nounLabel = noun === 'artist' ? 'nghệ sĩ' : 'thành viên'

  const toggleMember = (memberId: string) => {
    onChange(value.includes(memberId) ? value.filter((id) => id !== memberId) : [...value, memberId])
    setSearch('')
    setOpen(false)
  }

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener('pointerdown', closeOnOutsideClick)
    return () => window.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [])

  return (
    <div className="member-picker" ref={pickerRef}>
      <button
        type="button"
        className={`field-control picker-trigger${error ? ' has-error' : ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
      >
        <span>{value.length ? `Đã chọn ${value.length} ${nounLabel}` : `Chọn ${nounLabel}`}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="member-picker-menu">
          <label className="picker-search">
            <Search size={15} />
            <input
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`Tìm ${nounLabel}`}
              aria-label={`Tìm kiếm ${nounLabel}`}
            />
          </label>
          <div className="picker-options" role="listbox" aria-label={`${nounLabel} khả dụng`} aria-multiselectable="true">
            {filteredMembers.map((member) => {
              const selected = value.includes(member.id)
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="picker-option"
                  key={member.id}
                  onClick={() => toggleMember(member.id)}
                >
                  <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} size="sm" />
                  <span><strong>{member.stageName}</strong><small>{member.username ? `@${member.username}` : 'Chưa liên kết tài khoản'}</small></span>
                  {selected && <Check size={16} className="picker-check" />}
                </button>
              )
            })}
            {!filteredMembers.length && <p className="picker-empty">Không có {nounLabel} đang hoạt động nào khớp với tìm kiếm.</p>}
          </div>
          <div className="picker-footer">{value.length} người tham gia</div>
        </div>
      )}
      {selectedMembers.length > 0 && (
        <div className="selected-member-chips">
          {selectedMembers.map((member) => (
            <span className="member-chip" key={member.id}>
              <Avatar name={member.stageName} src={member.avatarUrl ?? undefined} size="sm" />
              {member.stageName}
              <button
                type="button"
                aria-label={`Remove ${member.stageName}`}
                onClick={() => toggleMember(member.id)}
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
      {error && <span className="field-error">{error}</span>}
    </div>
  )
}

export default MemberPicker
