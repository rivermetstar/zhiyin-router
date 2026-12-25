import { useState } from 'react'
import { Search } from 'lucide-react'
import { telegramAddress } from '../platforms/telegram-import.ts'
import './telegram.css'

export function ImportChoices<T extends { name: string }>({ items, selected, account, change, disabled, detail, address }: {
  items: T[]; selected: Set<T>; account: (item: T) => string; change: (next: Set<T>) => void
  disabled: boolean; detail?: (item: T) => string; address?: (item: T) => string
}) {
  const [filter, search] = useState('')
  const [limit, setLimit] = useState(24)
  const [reveal, setReveal] = useState(false)
  const term = filter.trim().replace(/^@/, '').toLowerCase()
  const shown = items.filter(row => !term || [row.name, account(row), address?.(row), detail?.(row)].join(' ').toLowerCase().includes(term))
  const all = shown.every(row => selected.has(row))
  const count = shown.filter(row => selected.has(row)).length
  return <>
    <label className="search"><Search/><input type="search" value={filter} placeholder="搜索名字或账号" aria-label="筛选导入联系人"
      onChange={e => { search(e.target.value); setLimit(24) }}/></label>
    <div className="row between tg-count">
      <b>已选 {selected.size} 位</b>
      {items.some(row => account(row).startsWith('+')) && <button className="link-btn" disabled={disabled}
        aria-pressed={reveal} onClick={() => setReveal(!reveal)}>{reveal ? '隐藏完整号码' : '显示完整号码'}</button>}
      <button className="link-btn" disabled={!shown.length || disabled} onClick={() => {
        const next = new Set(selected)
        shown.forEach(row => all ? next.delete(row) : next.add(row))
        change(next)
      }}>{term ? (all ? '取消选中搜索结果' : '选中搜索结果') : (all ? '取消全选' : '全选')}</button>
    </div>
    {term && count < selected.size && <small className="tg-filter-info">另有 {selected.size - count} 位已选联系人在当前筛选范围外。</small>}
    <div className="tg-people">
      {shown.slice(0, limit).map((row, i) => <label key={i}>
        <input type="checkbox" checked={selected.has(row)} disabled={disabled} onChange={e => {
          const next = new Set(selected)
          if (e.target.checked) next.add(row)
          else next.delete(row)
          change(next)
        }}/>
        <b dir="auto">{row.name}{detail && <small>{detail(row)}</small>}</b>
        <small dir="ltr">{address ? address(row) : reveal && account(row).startsWith('+') ? account(row) : telegramAddress({ account: account(row) })}</small>
      </label>)}
      {!shown.length && <p className="note">没有找到相关联系人</p>}
      {limit < shown.length && <button className="link-btn" onClick={() => setLimit(limit + 24)}>继续显示 · 共 {shown.length} 位</button>}
    </div>
  </>
}
