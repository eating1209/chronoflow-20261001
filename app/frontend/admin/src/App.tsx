import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, CircleUserRound, ClipboardList, KeyRound, LogOut, MapPin, Pencil, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
type User = { id: number; phone: string; disabled: boolean; created_at: string };
type Recurrence = { interval: number; unit: 'day' | 'week' | 'month' | 'year'; end_type: 'never' | 'date' | 'count'; end_value?: string | number };
type Event = { id: number; user_id: number; title: string; start_at: string; notes?: string | null; place_name?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null; recurrence?: Recurrence | null; reminder_minutes?: number | null; skipped_dates: string[] };
type Todo = { id: number; user_id: number; title: string; completed: boolean };
type Tab = 'users' | 'events' | 'todos';
const localDateTime = (value: string) => { const date = new Date(value); const p = (n: number) => String(n).padStart(2, '0'); return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`; };
const dateAfterDays = (value: string, days: number) => { const date = new Date(value); date.setDate(date.getDate() + days); const p = (n: number) => String(n).padStart(2, '0'); return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`; };

async function request<T>(path: string, key: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...init.headers } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || '请求失败');
  return payload as T;
}

export default function App() {
  const [key, setKey] = useState(sessionStorage.getItem('chronoflow-admin-token') || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [users, setUsers] = useState<User[]>([]); const [events, setEvents] = useState<Event[]>([]); const [todos, setTodos] = useState<Todo[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null); const [tab, setTab] = useState<Tab>('users');
  const [search, setSearch] = useState(''); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const [editEvent, setEditEvent] = useState<Event | null>(null); const [editTodo, setEditTodo] = useState<Todo | null>(null); const [userMenu, setUserMenu] = useState(false);
  const userRequest = useRef(0);

  async function loadUsers(adminKey = key) {
    setLoading(true); setError('');
    try { const data = await request<User[]>('/admin/users', adminKey); setUsers(data); setAuthenticated(true); sessionStorage.setItem('chronoflow-admin-token', adminKey); }
    catch (e) { setAuthenticated(false); setError(e instanceof Error ? e.message : '无法连接'); }
    finally { setLoading(false); }
  }
  async function login() {
    setLoading(true); setError('');
    try {
      const response = await fetch(`${API}/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || '登录失败');
      setKey(result.access_token); setPassword(''); await loadUsers(result.access_token);
    } catch (e) { setError(e instanceof Error ? e.message : '无法连接'); }
    finally { setLoading(false); }
  }
  async function chooseUser(user: User) {
    const requestId = ++userRequest.current;
    setSelectedUser(user); setUserMenu(false); setTab('events'); setEvents([]); setTodos([]); setSearch(''); setLoading(true); setError('');
    try { const [ev, td] = await Promise.all([request<Event[]>(`/admin/users/${user.id}/events`, key), request<Todo[]>(`/admin/users/${user.id}/todos`, key)]); if (requestId === userRequest.current) { setEvents(ev); setTodos(td); } }
    catch (e) { if (requestId === userRequest.current) setError(e instanceof Error ? e.message : '无法读取用户数据'); }
    finally { if (requestId === userRequest.current) setLoading(false); }
  }
  useEffect(() => { if (key) void loadUsers(key); }, []);
  async function updateStatus(user: User) {
    try { await request(`/admin/users/${user.id}/status?disabled=${!user.disabled}`, key, { method: 'PATCH' }); await loadUsers(); if (selectedUser?.id === user.id) setSelectedUser({ ...user, disabled: !user.disabled }); }
    catch (e) { setError(e instanceof Error ? e.message : '状态更新失败'); }
  }
  async function removeEvent(item: Event) {
    if (!window.confirm(`确定删除“${item.title}”及其重复规则吗？`)) return;
    try { await request(`/admin/events/${item.id}`, key, { method: 'DELETE' }); setEvents(items => items.filter(e => e.id !== item.id)); }
    catch (e) { setError(e instanceof Error ? e.message : '删除失败'); }
  }
  async function removeTodo(item: Todo) {
    if (!window.confirm(`确定删除待办“${item.title}”吗？`)) return;
    try { await request(`/admin/todos/${item.id}`, key, { method: 'DELETE' }); setTodos(items => items.filter(t => t.id !== item.id)); }
    catch (e) { setError(e instanceof Error ? e.message : '删除失败'); }
  }
  async function saveEvent(event: Event) {
    try { const saved = await request<Event>(`/admin/events/${event.id}`, key, { method: 'PUT', body: JSON.stringify({ title: event.title, start_at: event.start_at, notes: event.notes || null, place_name: event.place_name || null, address: event.address || null, latitude: event.latitude, longitude: event.longitude, recurrence: event.recurrence || null, reminder_minutes: event.reminder_minutes }) }); setEvents(items => items.map(e => e.id === saved.id ? saved : e)); setEditEvent(null); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
  }
  async function saveTodo(todo: Todo) {
    try { const saved = await request<Todo>(`/admin/todos/${todo.id}`, key, { method: 'PATCH', body: JSON.stringify({ title: todo.title, completed: todo.completed }) }); setTodos(items => items.map(t => t.id === saved.id ? saved : t)); setEditTodo(null); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败'); }
  }

  if (!authenticated) return <main className="login-page"><div className="login-card"><div className="brand-mark">心</div><p className="eyebrow">时纪流 · 管理后台</p><h1>管理工作台</h1><p className="muted">使用管理员账号登录。</p><form onSubmit={e => { e.preventDefault(); void login(); }}><label htmlFor="admin-name">管理员账号</label><div className="password-wrap"><CircleUserRound size={17}/><input id="admin-name" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoFocus /></div><label htmlFor="admin-password" style={{ marginTop: 16 }}>密码</label><div className="password-wrap"><KeyRound size={17}/><input id="admin-password" value={password} onChange={e => setPassword(e.target.value)} type="password" autoComplete="current-password" /></div>{error && <p className="error">{error}</p>}<button className="button primary wide" disabled={loading}>{loading ? '验证中…' : '进入后台'}<span>→</span></button></form><p className="footnote">管理操作仅限获授权的管理员使用</p></div></main>;

  const shownUsers = users.filter(user => user.phone.includes(search));
  const shownEvents = events.filter(event => `${event.title} ${event.place_name || ''} ${event.address || ''}`.toLowerCase().includes(search.toLowerCase()));
  const shownTodos = todos.filter(todo => todo.title.toLowerCase().includes(search.toLowerCase()));
  return <div className="shell"><aside className="sidebar"><div className="side-brand"><div className="brand-mark small">心</div><div><b>时纪流</b><span>管理后台</span></div></div><div className="side-label">管理</div>
    <button className={`side-link ${tab === 'users' ? 'active' : ''}`} onClick={() => { setTab('users'); setSelectedUser(null); }}><Users size={18}/> 用户管理</button>
    <button className={`side-link ${tab === 'events' ? 'active' : ''}`} onClick={() => selectedUser && setTab('events')} disabled={!selectedUser}><CalendarDays size={18}/> 日程内容</button>
    <button className={`side-link ${tab === 'todos' ? 'active' : ''}`} onClick={() => selectedUser && setTab('todos')} disabled={!selectedUser}><ClipboardList size={18}/> 待办清单</button>
    <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17}/><span>管理行为受权限保护</span></div><button className="side-link logout" onClick={() => { sessionStorage.removeItem('chronoflow-admin-token'); setAuthenticated(false); setKey(''); }}><LogOut size={17}/> 退出登录</button></div></aside>
    <main className="main"><header className="topbar"><div className="crumb">工作台 <span>/</span> {tab === 'users' ? '用户管理' : tab === 'events' ? '日程内容' : '待办清单'}</div><div className="top-right"><div className="admin-avatar">A</div><div><b>管理员</b><small>系统管理</small></div></div></header>
      <div className="page-content"><div className="page-heading"><div><p className="eyebrow">CONTROL CENTER</p><h1>{tab === 'users' ? '用户管理' : tab === 'events' ? '日程内容' : '待办清单'}</h1><p className="muted">{tab === 'users' ? '管理用户账号状态与个人数据。' : `${selectedUser?.phone || ''} · 查看和维护用户数据。`}</p></div>{tab !== 'users' && selectedUser && <div className="user-switch-wrap"><button className="button ghost" onClick={() => setUserMenu(!userMenu)}><CircleUserRound size={16}/>{selectedUser.phone}<ChevronDown size={15}/></button>{userMenu && <div className="user-menu">{users.map(u => <button key={u.id} onClick={() => void chooseUser(u)}>{u.phone}{u.disabled && <em>已禁用</em>}</button>)}</div>}</div>}</div>
      <div className="metrics"><div className="metric-card"><span className="metric-icon green"><Users size={17}/></span><div><small>注册用户</small><b>{users.length}</b></div><span className="metric-trend">全部账号</span></div><div className="metric-card"><span className="metric-icon orange"><CalendarDays size={17}/></span><div><small>当前用户日程</small><b>{selectedUser ? events.length : '—'}</b></div><span className="metric-trend">包含重复规则</span></div><div className="metric-card"><span className="metric-icon blue"><ClipboardList size={17}/></span><div><small>当前用户待办</small><b>{selectedUser ? todos.length : '—'}</b></div><span className="metric-trend">未完成与已完成</span></div></div>
      {error && <div className="alert"><span>{error}</span><button onClick={() => setError('')}><X size={16}/></button></div>}
      <section className="panel"><div className="panel-head"><div><h2>{tab === 'users' ? '用户列表' : tab === 'events' ? '日程列表' : '待办列表'}</h2><p>{tab === 'users' ? '选择用户可查看其日程和待办。' : '管理员对内容的修改会同步到用户账号。'}</p></div><div className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索" /></div></div>
        {loading ? <div className="loading">加载中…</div> : tab === 'users' ? <div className="table-wrap"><table><thead><tr><th>用户</th><th>注册时间</th><th>账号状态</th><th className="align-right">操作</th></tr></thead><tbody>{shownUsers.map(user => <tr key={user.id} onClick={() => void chooseUser(user)} className="clickable"><td><div className="user-cell"><span className="user-avatar">{user.phone.slice(-2)}</span><div><b>{user.phone}</b><small>用户 ID · {user.id}</small></div></div></td><td>{new Date(user.created_at).toLocaleDateString()}</td><td><span className={`status ${user.disabled ? 'disabled' : ''}`}><i/>{user.disabled ? '已禁用' : '正常'}</span></td><td className="align-right"><button className="text-action" onClick={e => { e.stopPropagation(); void chooseUser(user); }}>查看数据</button><button className={`text-action ${user.disabled ? '' : 'danger-action'}`} onClick={e => { e.stopPropagation(); void updateStatus(user); }}>{user.disabled ? '解禁账号' : '禁用账号'}</button></td></tr>)}</tbody></table>{shownUsers.length === 0 && <div className="empty-state">没有匹配的用户</div>}</div>
          : tab === 'events' ? <div className="table-wrap"><table><thead><tr><th>日程</th><th>首次时间</th><th>地点</th><th>重复 / 提醒</th><th className="align-right">操作</th></tr></thead><tbody>{shownEvents.map(event => <tr key={event.id}><td><div className="content-cell"><span className="content-icon event-icon"><CalendarDays size={16}/></span><div><b>{event.title}</b>{event.notes && <small>{event.notes}</small>}</div></div></td><td>{new Date(event.start_at).toLocaleString()}</td><td>{event.place_name && <span className="place-cell"><MapPin size={13}/>{event.place_name}</span>}{event.address && <small className="table-sub">详细地址 · {event.address}</small>}{!event.place_name && !event.address && <span className="subtle">未设置</span>}</td><td><span className="subtle">{event.recurrence ? `每 ${event.recurrence.interval} ${({ day: '天', week: '周', month: '月', year: '年' } as const)[event.recurrence.unit]}` : '不重复'}</span>{event.reminder_minutes != null && <small className="table-sub">提醒 · {event.reminder_minutes} 分钟前</small>}</td><td className="align-right actions"><button className="icon-button" title="编辑" onClick={() => setEditEvent(event)}><Pencil size={15}/></button><button className="icon-button danger" title="删除" onClick={() => void removeEvent(event)}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{shownEvents.length === 0 && <div className="empty-state">该用户暂无日程</div>}</div>
          : <div className="table-wrap"><table><thead><tr><th>待办事项</th><th>完成状态</th><th className="align-right">操作</th></tr></thead><tbody>{shownTodos.map(todo => <tr key={todo.id}><td><div className="content-cell"><span className={`todo-check ${todo.completed ? 'complete' : ''}`}>{todo.completed && <Check size={13}/>}</span><b className={todo.completed ? 'strike' : ''}>{todo.title}</b></div></td><td><span className={`status ${todo.completed ? '' : 'pending'}`}><i/>{todo.completed ? '已完成' : '未完成'}</span></td><td className="align-right actions"><button className="icon-button" title="编辑" onClick={() => setEditTodo(todo)}><Pencil size={15}/></button><button className="icon-button danger" title="删除" onClick={() => void removeTodo(todo)}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{shownTodos.length === 0 && <div className="empty-state">该用户暂无待办</div>}</div>}
      </section><p className="privacy-note"><ShieldCheck size={14}/> 用户个人内容仅向授权管理员展示；请按内部管理规范使用。</p></div>
    </main>
    {editEvent && <EventModal event={editEvent} onClose={() => setEditEvent(null)} onSave={saveEvent}/>}
    {editTodo && <TodoModal todo={editTodo} onClose={() => setEditTodo(null)} onSave={saveTodo}/>}
  </div>;
}

function EventModal({ event, onClose, onSave }: { event: Event; onClose: () => void; onSave: (event: Event) => void }) {
  const [draft, setDraft] = useState(() => event.recurrence?.end_type === 'never'
    ? { ...event, recurrence: { ...event.recurrence, end_type: 'date' as const, end_value: dateAfterDays(event.start_at, 7) } }
    : event);
  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="edit-modal" onSubmit={e => { e.preventDefault(); onSave(draft); }}><div className="modal-head"><div><p className="eyebrow">编辑日程</p><h2>编辑日程</h2></div><button type="button" className="icon-button" onClick={onClose}><X size={18}/></button></div>
    <label>标题<input required value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
    <label>时间<input type="datetime-local" required value={localDateTime(draft.start_at)} onChange={e => { const startAt = new Date(e.target.value).toISOString(); const recurrence = draft.recurrence?.end_type === 'date' && String(draft.recurrence.end_value || '') < e.target.value.slice(0, 10) ? { ...draft.recurrence, end_value: dateAfterDays(startAt, 7) } : draft.recurrence; setDraft({ ...draft, start_at: startAt, recurrence }); }}/></label>
    <label>备注<textarea value={draft.notes || ''} onChange={e => setDraft({ ...draft, notes: e.target.value })}/></label>
    <label>地图选点名称<input value={draft.place_name || ''} onChange={e => setDraft({ ...draft, place_name: e.target.value })}/></label>
    <label>详细地址（选填）<input value={draft.address || ''} onChange={e => setDraft({ ...draft, address: e.target.value })}/></label>
    <div className="field-split"><label>纬度<input type="number" step="any" value={draft.latitude ?? ''} onChange={e => setDraft({ ...draft, latitude: e.target.value === '' ? null : Number(e.target.value) })}/></label><label>经度<input type="number" step="any" value={draft.longitude ?? ''} onChange={e => setDraft({ ...draft, longitude: e.target.value === '' ? null : Number(e.target.value) })}/></label></div>
    <label>提醒提前分钟数<input type="number" min="0" value={draft.reminder_minutes ?? ''} onChange={e => setDraft({ ...draft, reminder_minutes: e.target.value === '' ? null : Number(e.target.value) })}/></label>
    <label className="check-label"><input type="checkbox" checked={!!draft.recurrence} onChange={e => setDraft({ ...draft, recurrence: e.target.checked ? { interval: 1, unit: 'week', end_type: 'date', end_value: dateAfterDays(draft.start_at, 7) } : null })}/> 重复日程</label>
    {draft.recurrence && <><div className="field-split"><label>间隔<input type="number" min="1" value={draft.recurrence.interval} onChange={e => setDraft({ ...draft, recurrence: { ...draft.recurrence!, interval: Math.max(1, Number(e.target.value)) } })}/></label><label>周期<select value={draft.recurrence.unit} onChange={e => setDraft({ ...draft, recurrence: { ...draft.recurrence!, unit: e.target.value as Recurrence['unit'] } })}><option value="day">天</option><option value="week">周</option><option value="month">月</option><option value="year">年</option></select></label></div>
      <div className="field-split"><label>结束条件<select value={draft.recurrence.end_type === 'never' ? 'date' : draft.recurrence.end_type} onChange={e => setDraft({ ...draft, recurrence: { ...draft.recurrence!, end_type: e.target.value as Recurrence['end_type'], end_value: e.target.value === 'date' ? dateAfterDays(draft.start_at, 7) : 10 } })}><option value="date">指定日期</option><option value="count">重复指定次数</option></select></label><label>{draft.recurrence.end_type === 'date' ? '结束日期' : '重复次数'}<input type={draft.recurrence.end_type === 'date' ? 'date' : 'number'} min={draft.recurrence.end_type === 'date' ? draft.start_at.slice(0, 10) : 1} value={String(draft.recurrence.end_value ?? '')} onChange={e => setDraft({ ...draft, recurrence: { ...draft.recurrence!, end_value: draft.recurrence?.end_type === 'date' ? e.target.value : Number(e.target.value) } })}/></label></div></>}
    <p className="modal-hint">已跳过日期会保留；改动将作用于整个重复日程。</p><div className="modal-actions"><button type="button" className="button ghost" onClick={onClose}>取消</button><button className="button primary">保存修改</button></div></form></div>;
}
function TodoModal({ todo, onClose, onSave }: { todo: Todo; onClose: () => void; onSave: (todo: Todo) => void }) {
  const [draft, setDraft] = useState(todo);
  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="edit-modal compact" onSubmit={e => { e.preventDefault(); onSave(draft); }}><div className="modal-head"><div><p className="eyebrow">编辑待办</p><h2>编辑待办</h2></div><button type="button" className="icon-button" onClick={onClose}><X size={18}/></button></div><label>待办事项<input required value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label><label className="check-label"><input type="checkbox" checked={draft.completed} onChange={e => setDraft({ ...draft, completed: e.target.checked })}/> 已完成</label><div className="modal-actions"><button type="button" className="button ghost" onClick={onClose}>取消</button><button className="button primary">保存修改</button></div></form></div>;
}
