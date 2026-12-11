import { zipSync, strToU8 } from 'fflate'
import type { Artist, MusicProject } from '../../../dashboard/types'
import { getProjectStatus } from './project.service'

const headings = [
  'Tên bài hát',
  'Số người tham gia',
  'Nghệ sĩ',
  'Ngày bắt đầu PJ',
  'Deadline',
  'Tiến độ',
  'Trạng thái',
  'Cập nhật lần cuối',
]

export function createProjectsWorkbook(
  projects: MusicProject[],
  members: Artist[],
  month?: string,
): Uint8Array {
  const selectedProjects = projects
    .filter((project) => !month || project.startDate.startsWith(month))
    .sort((left, right) => left.startDate.localeCompare(right.startDate) || left.songName.localeCompare(right.songName))
  const memberNames = new Map(members.map((member) => [member.id, member.stageName]))
  const rows = selectedProjects.map((project) => [
    project.songName,
    project.memberIds.length,
    project.memberIds.map((id) => memberNames.get(id) ?? 'Thành viên không xác định').join(', '),
    project.startDate,
    project.deadline,
    project.completed || project.progress >= 100 ? 100 : project.progress,
    statusLabel(getProjectStatus(project)),
    project.updatedAt.slice(0, 10),
  ])
  const tableRows = [headings, ...rows].map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex + 1)}${rowIndex + 1}`
      if (typeof value === 'number') return `<c r="${ref}"><v>${value}</v></c>`
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
    }).join('')
    return `<row r="${rowIndex + 1}">${cells}</row>`
  }).join('')
  const lastRow = rows.length + 1

  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Danh sách PJ" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<dimension ref="A1:H${lastRow}"/><sheetData>${tableRows}</sheetData></worksheet>`,
    ),
  })
}

export function exportProjectsToExcel(projects: MusicProject[], members: Artist[], month?: string): number {
  const selectedProjects = projects.filter((project) => !month || project.startDate.startsWith(month))
  if (!selectedProjects.length) return 0

  const workbook = createProjectsWorkbook(selectedProjects, members)
  const fileBytes = new Uint8Array(workbook)
  const file = new Blob([fileBytes.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = `pj-projects${month ? `-${month}` : ''}.xlsx`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return selectedProjects.length
}

function statusLabel(status: ReturnType<typeof getProjectStatus>): string {
  if (status === 'in-progress') return 'Đang thực hiện'
  if (status === 'overdue') return 'Quá hạn'
  return 'Hoàn thành'
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[character] ?? character)
}

function columnName(column: number): string {
  let name = ''
  let current = column
  while (current > 0) {
    current -= 1
    name = String.fromCharCode(65 + (current % 26)) + name
    current = Math.floor(current / 26)
  }
  return name
}
