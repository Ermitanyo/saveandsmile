import { fmtMonth, todayManila } from '../../lib/format.js';
import { monthGrid } from '../../lib/calendar.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// A month as a 6-week grid. renderDay(date) draws what goes inside each day.
// onDayClick(date) is optional (clicking the date number).
// onCellClick(date) is optional (clicking an empty part of the day; buttons inside keep their own action).
export default function MonthGrid({ month, renderDay, onDayClick, dayClass, onCellClick }) {
  const today = todayManila();
  return (
    <div className="month-grid" role="grid" aria-label={fmtMonth(month)}>
      {DOW.map((d) => <div key={d} className="mg-dow" role="columnheader">{d}</div>)}
      {monthGrid(month).map((date) => {
        const outside = date.slice(0, 7) !== month;
        const clickable = onCellClick && onCellClick(date, true);
        const cls = ['mg-day', outside && 'outside', date === today && 'today', clickable && 'clickable', dayClass && dayClass(date)].filter(Boolean).join(' ');
        return (
          <div key={date} role="gridcell" className={cls}
            onClick={clickable ? (e) => { if (!e.target.closest('button')) onCellClick(date); } : undefined}>
            {onDayClick ? (
              <button type="button" className="mg-num" onClick={() => onDayClick(date)} aria-label={`Open ${date}`}>{Number(date.slice(8))}</button>
            ) : <span className="mg-num">{Number(date.slice(8))}</span>}
            <div className="mg-body">{renderDay(date)}</div>
          </div>
        );
      })}
    </div>
  );
}
