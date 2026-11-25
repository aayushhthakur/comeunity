import { useState, useEffect, useCallback, useMemo } from 'react';
import { Columns, Plus, RefreshCw, Flag, X, AlertTriangle, Archive, CalendarDays } from 'lucide-react';
import {
  loadBoard, saveBoard, syncBacklog, generateSprint, closeSprint,
  currentSprintWindow, getSprintCapacity, committedHours, needsKillOrCommit,
  EFFORT_POINTS, EFFORT_HOURS,
} from '../lib/backlogEngine';
import { PRIORITIES } from '../data/theme';
import AnimatedTabs from '../components/AnimatedTabs';
import { syncCalendar, getCalendarStatus, getCalendarSchedule } from '../lib/calendarBridge';

const COLS = [
  { id: 'backlog', label: 'Backlog', color: '#64748B' },
  { id: 'sprint', label: 'This Sprint', color: '#5C8FE0' },
  { id: 'progress', label: 'In Progress', color: '#E5A22E' },
  { id: 'done', label: 'Done', color: '#2FB186' },
];
const WIP_LIMIT = 3;

const THEME_COLORS = { mbb: '#1FC1A1', aipm: '#5C8FE0', firms: '#997BE0' };
const SOURCE_ICONS = { routine: '⏱', roadmap: '🗺', resource: '📚', braingames: '🧠', manual: '✍️' };

function Chip({ children, color }) {
  return (
    <span style={{ fontSize: 9.5, fontWeight: 700, color, background: `${color}14`, border: `1px solid ${color}30`, borderRadius: 4, padding: '1px 6px', whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

function Card({ item, colId, onDragStart, onDrop, onDropItem, onCommitNow }) {
  const koc = needsKillOrCommit(item);
  const tc = THEME_COLORS[item.theme_tag] || '#64748B';
  return (
    <div
      draggable
      onDragStart={e => onDragStart(e, item.id, colId)}
      style={{
        background: 'rgba(255,255,255,0.03)', border: `1px solid ${koc ? 'rgba(222,94,94,0.4)' : 'rgba(255,255,255,0.08)'}`,
        borderRadius: 10, padding: '10px 12px', cursor: 'grab', marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11, fontWeight: 800, color: '#E5A22E' }}>{item.score ?? '—'}</span>
        <Chip color={tc}>{item.theme_tag}</Chip>
        <Chip color="#94A3B8">{SOURCE_ICONS[item.source] || '•'} {item.source}</Chip>
        <Chip color={item.effort === 'L' ? '#DE5E5E' : item.effort === 'M' ? '#E5A22E' : '#2FB186'}>{item.effort} · {EFFORT_HOURS[item.effort]}h</Chip>
        {item.missed_count > 0 && <Chip color="#DE5E5E">missed ×{item.missed_count}</Chip>}
      </div>
      <div style={{ fontSize: 12.5, color: '#E2E8F0', lineHeight: 1.45, marginBottom: item.why ? 5 : 0 }}>{item.title}</div>
      {item.why && <div style={{ fontSize: 10, color: 'rgba(226,232,240,0.35)', fontFamily: '"JetBrains Mono", monospace' }}>{item.why}</div>}
      {koc && colId === 'backlog' && (
        <div style={{ marginTop: 8, display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 10, fontWeight: 800, color: '#DE5E5E', textTransform: 'uppercase', letterSpacing: '0.06em' }}>⚑ Kill or commit</span>
          <button onClick={() => onDropItem(item.id)} style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: '#DE5E5E', background: 'rgba(222,94,94,0.1)', border: '1px solid rgba(222,94,94,0.3)', borderRadius: 5, padding: '2px 8px', cursor: 'pointer' }}>Drop</button>
          <button onClick={() => onCommitNow(item.id)} style={{ fontSize: 10, fontWeight: 700, color: '#5C8FE0', background: 'rgba(92,143,224,0.1)', border: '1px solid rgba(92,143,224,0.3)', borderRadius: 5, padding: '2px 8px', cursor: 'pointer' }}>Commit</button>
        </div>
      )}
    </div>
  );
}

export default function SprintBoard() {
  const [board, setBoard] = useState(() => loadBoard());
  const [warn, setWarn] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [themeFilter, setThemeFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [form, setForm] = useState({ title: '', effort: 'M', theme_tag: 'mbb', due_date: '' });
  const [cal, setCal] = useState(() => getCalendarStatus());
  const [syncing, setSyncing] = useState(false);

  const window_ = useMemo(() => currentSprintWindow(), []);
  const capacity = useMemo(() => getSprintCapacity(window_), [board.history?.length]);

  useEffect(() => { setBoard(syncBacklog()); }, []);

  const flash = (msg) => { setWarn(msg); setTimeout(() => setWarn(''), 3000); };

  // Push the board to the sidecar and absorb whatever the calendar said back.
  // Silent when the sidecar is down — the board is the owner and works alone.
  const runCalendarSync = useCallback(async (loud = false) => {
    setSyncing(true);
    const r = await syncCalendar();
    if (r.board) setBoard({ ...r.board });
    setCal(getCalendarStatus());
    setSyncing(false);
    if (r.notes?.length) flash(r.notes.join(' \u00b7 '));
    else if (loud && r.online === false) flash('Sync sidecar offline \u2014 run `npm run sync` in the project folder.');
    else if (loud) flash('Calendar in sync.');
  }, []);

  useEffect(() => { runCalendarSync(false); }, [runCalendarSync]);

  const persist = useCallback((next) => { saveBoard(next); setBoard({ ...next }); }, []);

  const handleDragStart = (e, id, from) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ id, from }));
  };

  const handleDrop = (e, to) => {
    e.preventDefault();
    let payload;
    try { payload = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
    const { id, from } = payload;
    if (from === to) return;
    if (to === 'progress' && board.columns.progress.length >= WIP_LIMIT) {
      flash(`WIP limit: max ${WIP_LIMIT} items In Progress — finish one first.`);
      return;
    }
    const next = { ...board, columns: { ...board.columns } };
    next.columns[from] = next.columns[from].filter(x => x !== id);
    next.columns[to] = [...next.columns[to], id];
    persist(next);
  };

  const dropItem = (id) => {
    const next = { ...board, dropped: [...(board.dropped || []), id], columns: { ...board.columns } };
    for (const c of Object.keys(next.columns)) next.columns[c] = next.columns[c].filter(x => x !== id);
    delete next.items[id];
    persist(next);
    flash('Dropped — it will not be re-derived.');
  };

  const commitNow = (id) => {
    const next = { ...board, columns: { ...board.columns } };
    next.columns.backlog = next.columns.backlog.filter(x => x !== id);
    next.columns.sprint = [...next.columns.sprint, id];
    persist(next);
  };

  const addManual = () => {
    if (!form.title.trim()) return;
    const id = `manual_${Date.now()}`;
    const item = { id, title: form.title.trim(), source: 'manual', theme_tag: form.theme_tag, effort: form.effort, missed_count: 0, first_missed_date: null, due_date: form.due_date || null, score: null, why: 'manual item' };
    const next = { ...board, items: { ...board.items, [id]: item }, columns: { ...board.columns, backlog: [id, ...board.columns.backlog] } };
    persist(next);
    setShowAdd(false);
    setForm({ title: '', effort: 'M', theme_tag: 'mbb', due_date: '' });
  };

  const committed = committedHours(board);
  const overCap = committed > capacity.hours * 0.8;

  const visible = (id) => {
    const i = board.items[id];
    if (!i) return false;
    if (themeFilter !== 'all' && i.theme_tag !== themeFilter) return false;
    if (sourceFilter !== 'all' && i.source !== sourceFilter) return false;
    return true;
  };

  const lastSprint = (board.history || [])[board.history?.length - 1];

  return (
    <div style={{ padding: '32px 32px 60px' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <Columns size={20} color="#1FC1A1" />
              <h1 className="section-title" style={{ fontSize: 36 }}>Sprint Board</h1>
            </div>
            <div style={{ fontSize: 13, color: 'rgba(226,232,240,0.5)' }}>
              Sprint <strong style={{ color: '#1FC1A1' }}>{window_.label}</strong> · backlog auto-derived from what you missed — nothing to log manually.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setBoard(syncBacklog())} className="btn-secondary" style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}><RefreshCw size={13} /> Refresh</button>
            <button onClick={() => setShowAdd(true)} className="btn-secondary" style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}><Plus size={13} /> Add Task</button>
            <button onClick={() => runCalendarSync(true)} disabled={syncing} className="btn-secondary" style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, opacity: syncing ? 0.5 : 1 }}><CalendarDays size={13} /> {syncing ? 'Syncing\u2026' : 'Sync Calendar'}</button>
            <button onClick={() => { const r = generateSprint(); setBoard({ ...r.board }); runCalendarSync(false); }} className="btn-primary" style={{ padding: '8px 14px', fontSize: 12 }}>⚡ Generate Sprint</button>
            <button onClick={() => { if (confirm('Close this sprint? Done items archive; leftovers return to backlog with missed_count +1.')) setBoard({ ...closeSprint() }); }} className="btn-secondary" style={{ padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}><Archive size={13} /> Close Sprint</button>
          </div>
        </div>

        {/* Capacity bar */}
        <div className="glass-card" style={{ padding: '14px 18px', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#E2E8F0' }}>
              Capacity: <span style={{ color: '#1FC1A1', fontFamily: '"JetBrains Mono", monospace' }}>{capacity.hours}h</span>
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#E2E8F0' }}>
              Committed: <span style={{ color: overCap ? '#DE5E5E' : '#E5A22E', fontFamily: '"JetBrains Mono", monospace' }}>{committed}h</span>
            </span>
            <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>{capacity.source === 'velocity' ? `capacity from ${capacity.note}` : 'capacity from class timetable · 20% buffer kept'}</span>
            {lastSprint && <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)', marginLeft: 'auto' }}>last sprint: {lastSprint.velocityPts} pts velocity · {lastSprint.carryRate}% carry-over</span>}
          </div>
          <div style={{ position: 'relative', background: 'rgba(255,255,255,0.06)', height: 8, borderRadius: 4, overflow: 'visible' }}>
            <div style={{ width: `${Math.min(100, (committed / (capacity.hours || 1)) * 100)}%`, height: '100%', background: overCap ? '#DE5E5E' : 'linear-gradient(90deg,#1FC1A1,#5C8FE0)', borderRadius: 4, transition: 'width 0.4s' }} />
            <div style={{ position: 'absolute', top: -3, bottom: -3, left: '80%', width: 2, background: 'rgba(226,232,240,0.5)' }} title="80% commit line" />
          </div>
        </div>

        {/* Calendar sync strip */}
        <div className="glass-card" style={{ padding: '10px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <CalendarDays size={14} color={cal.online ? '#1FC1A1' : 'rgba(226,232,240,0.3)'} />
          <span style={{ fontSize: 11.5, fontWeight: 700, color: '#E2E8F0' }}>Google Calendar</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: cal.online ? '#2FB186' : '#DE5E5E' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: cal.online ? '#2FB186' : '#DE5E5E' }} />
            {cal.online ? 'bridged' : 'sidecar offline'}
          </span>
          {cal.online && (
            <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.55)', fontFamily: '"JetBrains Mono", monospace' }}>
              {cal.blocks || 0} blocks scheduled
              {cal.calendarSyncedAt ? ` \u00b7 calendar pass ${new Date(cal.calendarSyncedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ' \u00b7 awaiting first calendar pass'}
            </span>
          )}
          {!cal.online && (
            <span style={{ fontSize: 11, color: 'rgba(226,232,240,0.4)' }}>
              run <code style={{ fontFamily: '"JetBrains Mono", monospace', color: '#E5A22E' }}>npm run sync</code> to bridge the board to your calendar
            </span>
          )}
          {cal.unplaced > 0 && (
            <span style={{ fontSize: 10.5, fontWeight: 700, color: '#E5A22E', background: 'rgba(229,162,46,0.1)', border: '1px solid rgba(229,162,46,0.3)', borderRadius: 5, padding: '2px 8px' }}>
              {cal.unplaced} item{cal.unplaced > 1 ? 's' : ''} won’t fit — over-committed
            </span>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 10, color: 'rgba(226,232,240,0.3)' }}>
            move = reschedule · delete = back to backlog · green = done
          </span>
        </div>

        {/* Filters + warning */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700 }}>Theme</span>
          <AnimatedTabs
            size="sm"
            ariaLabel="Filter by theme"
            value={themeFilter}
            onChange={setThemeFilter}
            items={[
              { id: 'all', label: 'all' },
              ...PRIORITIES.map(p => ({ id: p.id, label: p.id, color: THEME_COLORS[p.id] })),
            ]}
          />
          <span style={{ fontSize: 10.5, color: 'rgba(226,232,240,0.4)', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, marginLeft: 10 }}>Source</span>
          <AnimatedTabs
            size="sm"
            accent="#5C8FE0"
            ariaLabel="Filter by source"
            value={sourceFilter}
            onChange={setSourceFilter}
            items={['all', 'routine', 'roadmap', 'resource', 'braingames', 'manual'].map(s => ({ id: s, label: s }))}
          />
          {warn && (
            <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#E5A22E', background: 'rgba(229,162,46,0.1)', border: '1px solid rgba(229,162,46,0.3)', borderRadius: 8, padding: '6px 12px' }}>
              <AlertTriangle size={13} /> {warn}
            </span>
          )}
        </div>

        {/* Board */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
          {COLS.map(col => {
            const ids = board.columns[col.id].filter(visible);
            const isProgress = col.id === 'progress';
            return (
              <div key={col.id}
                onDragOver={e => e.preventDefault()}
                onDrop={e => handleDrop(e, col.id)}
                style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: 12, minHeight: 320 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: col.color }} />
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#E2E8F0', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{col.label}</span>
                  <span style={{ fontSize: 11, fontFamily: '"JetBrains Mono", monospace', color: isProgress && board.columns.progress.length >= WIP_LIMIT ? '#DE5E5E' : 'rgba(226,232,240,0.4)' }}>
                    {board.columns[col.id].length}{isProgress ? `/${WIP_LIMIT}` : ''}
                  </span>
                </div>
                {ids.map(id => (
                  <Card key={id} item={board.items[id]} colId={col.id}
                    onDragStart={handleDragStart} onDropItem={dropItem} onCommitNow={commitNow} />
                ))}
                {ids.length === 0 && <div style={{ fontSize: 11, color: 'rgba(226,232,240,0.25)', textAlign: 'center', padding: '24px 0' }}>{col.id === 'backlog' ? 'Nothing derived — you are caught up.' : 'Drag cards here'}</div>}
              </div>
            );
          })}
        </div>

        {/* Add task modal */}
        {showAdd && (
          <div onClick={() => setShowAdd(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
            <div onClick={e => e.stopPropagation()} className="glass-card" style={{ width: 420, padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <span style={{ fontFamily: '"Instrument Serif", serif', fontSize: 20, color: '#E2E8F0' }}>Add Task</span>
                <button onClick={() => setShowAdd(false)} style={{ background: 'none', border: 'none', color: 'rgba(226,232,240,0.4)', cursor: 'pointer' }}><X size={16} /></button>
              </div>
              <input className="input-field" placeholder="Task title" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} style={{ marginBottom: 10 }} />
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <select value={form.effort} onChange={e => setForm(f => ({ ...f, effort: e.target.value }))} className="input-field" style={{ flex: 1 }}>
                  <option value="S">S · {EFFORT_HOURS.S}h</option><option value="M">M · {EFFORT_HOURS.M}h</option><option value="L">L · {EFFORT_HOURS.L}h</option>
                </select>
                <select value={form.theme_tag} onChange={e => setForm(f => ({ ...f, theme_tag: e.target.value }))} className="input-field" style={{ flex: 1 }}>
                  {PRIORITIES.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </div>
              <input type="date" className="input-field" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} style={{ marginBottom: 16, colorScheme: 'dark' }} />
              <button className="btn-primary" style={{ width: '100%', padding: 12 }} onClick={addManual}>Add to Backlog</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
