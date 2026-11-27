import { useEffect, useState } from 'react';
import { api } from '../../../services/api.js';
import { getSession } from '../../../services/auth.js';
import BandBookingRequest from '../../../components/BandBookingRequest.jsx';
import BookingCalendar, { ScheduleRequestModal } from '../../../components/BookingCalendar.jsx';
import '../parent.css';
import './parentBook.css';

const LESSON_FEE     = 500;
const INSTRUMENT_CHOICES = ['Guitar', 'Bass', 'Voice', 'Piano', 'Drums'];

const CHILD_COLORS = ['#f87171','#fb923c','#facc15','#4ade80','#60a5fa','#c084fc','#f472b6'];
const childColor = name => CHILD_COLORS[(name?.charCodeAt(0)||0) % CHILD_COLORS.length];
const initials   = name => name?.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase() || '?';
const peso       = n => `₱${Number(n).toLocaleString('en-PH')}`;

const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTHS = ['January','February','March','April','May','June','July',
                'August','September','October','November','December'];

function getWeekDates(offset = 0) {
  const today = new Date();
  today.setDate(today.getDate() + offset * 7);
  const dow = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    dates.push({ iso: d.toLocaleDateString('en-CA'), day: d.getDate(),
      name: DAYS[d.getDay()], month: MONTHS[d.getMonth()], year: d.getFullYear() });
  }
  return dates;
}

const toDate   = iso => iso?.includes('T') ? new Date(iso) : new Date((iso||'')+'T12:00:00');
const fmtShort = iso => toDate(iso).toLocaleDateString('en-PH', { month:'short', day:'numeric', year:'numeric' });
const toAmPm   = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h < 12 ? 'AM' : 'PM';
  const hr = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hr}:${String(m).padStart(2,'0')} ${ap}`;
};

/* ── Confirm booking overlay ── */
function BookConfirm({ slot, instrument, coach, selectedChild, onConfirm, onCancel, busy }) {
  return (
    <div className="pb__overlay" onClick={onCancel}>
      <div className="pb__confirmcard" onClick={e => e.stopPropagation()}>
        <div className="pb__confirmcardicon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1c2456" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2"/>
            <line x1="16" y1="2" x2="16" y2="6"/>
            <line x1="8" y1="2" x2="8" y2="6"/>
            <line x1="3" y1="10" x2="21" y2="10"/>
          </svg>
        </div>
        <h3 className="pb__confirmcardtitle">Confirm Booking</h3>
        <p className="pb__confirmcardsub">Please review the lesson details before confirming.</p>

        <div className="pb__confirmcardrows">
          <div className="pb__confirmcardrow"><span>Child</span><b>{selectedChild}</b></div>
          <div className="pb__confirmcardrow"><span>Teacher</span><b>Teacher {coach.name}</b></div>
          <div className="pb__confirmcardrow"><span>Instrument</span><b>{instrument}</b></div>
          <div className="pb__confirmcardrow"><span>Date</span><b>{slot.dateLabel}</b></div>
          <div className="pb__confirmcardrow"><span>Time</span><b>{toAmPm(slot.start)} – {toAmPm(slot.end)}</b></div>
          <div className="pb__confirmcardrow"><span>Duration</span><b>60 minutes</b></div>
          <div className="pb__confirmcardfee"><span>Lesson Fee</span><b>{peso(LESSON_FEE)}</b></div>
        </div>

        <div className="pb__confirmcardnote">
          Pay cash to Teacher {coach.name.split(' ')[0]} after the lesson. Nothing is charged now.
        </div>

        <div className="pb__confirmcardbtns">
          <button className="pb__confirmcardcancel" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="pb__confirmcardok" onClick={onConfirm} disabled={busy}>
            {busy ? 'Booking…' : 'Confirm Booking'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Receipt overlay — REMOVED (toast replaces it) ── */

export default function ParentBook() {
  const [children, setChildren]           = useState([]);
  const [selectedChild, setSelectedChild] = useState('');
  const [bookingMode, setBookingMode]     = useState('solo');
  const [coaches, setCoaches]             = useState([]);
  const [instrument, setInstrument]       = useState('Guitar');
  const [coachId, setCoachId]             = useState('');
  const [allSlots, setAllSlots]           = useState([]);
  const [scheduleRequests, setScheduleRequests] = useState([]);
  const [loadedSlotsKey, setLoadedSlotsKey] = useState('');
  const [loadedRequestsKey, setLoadedRequestsKey] = useState('');
  const [weekOffset, setWeekOffset]       = useState(0);
  const [confirmSlot, setConfirmSlot]     = useState(null);
  const [requestSlot, setRequestSlot]     = useState(null);
  const [busy, setBusy]                   = useState(false);
  const [requestBusy, setRequestBusy]     = useState(false);
  const [error, setError]                 = useState('');
  const [flash, setFlash]                 = useState('');
  const [recentBookings, setRecentBookings] = useState([]);
  const requesterName = getSession()?.user?.name;

  const weekDates  = getWeekDates(weekOffset);

  const availableInstruments = INSTRUMENT_CHOICES;

  const matchedCoaches = coaches.filter(c => c.instruments.includes(instrument));
  const coach = matchedCoaches.find(c => String(c.id) === String(coachId)) || matchedCoaches[0] || null;
  const activeCoachId = coach?.id ?? null;
  const dataKey = activeCoachId ? `${activeCoachId}:${weekOffset}` : '';
  const slotsLoaded = Boolean(dataKey && loadedSlotsKey === dataKey);
  const requestsLoaded = Boolean(dataKey && loadedRequestsKey === dataKey);
  const bookingDataLoading = Boolean(activeCoachId && (!slotsLoaded || !requestsLoaded));

  useEffect(() => {
    api.get('/parent/children')
      .then(d => { const kids = d.children || []; setChildren(kids); if (kids.length) setSelectedChild(kids[0].name); })
      .catch(e => setError(e.message));
    api.get('/parent/book/coaches')
      .then(d => {
        const list = d.coaches || [];
        setCoaches(list);
      })
      .catch(e => setError(e.message));
    api.get('/parent/book/slots')
      .then(d => setRecentBookings(d.recentBookings || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeCoachId) return undefined;
    let active = true;
    const refresh = () => {
      api.get(`/parent/book/schedule-requests?coachId=${activeCoachId}`)
        .then(d => {
          if (!active) return;
          setScheduleRequests(d.requests || []);
          setLoadedRequestsKey(dataKey);
        })
        .catch(e => {
          if (!active) return;
          setError(e.message);
          setLoadedRequestsKey(dataKey);
        });
      api.get(`/parent/book/dates?coachId=${activeCoachId}`)
        .then(async d => {
          const currentWeek = new Set(getWeekDates(weekOffset).map(day => day.iso));
          const dates = (d.dates || []).filter(date => currentWeek.has(date));
          const results = await Promise.all(
            dates.map(date =>
              api.get(`/parent/book/slotsByDate?coachId=${activeCoachId}&date=${date}`)
                .then(r => (r.slots || []).map(s => ({ ...s, date, dateLabel: fmtShort(date) })))
                .catch(() => [])
            )
          );
          if (!active) return;
          setAllSlots(results.flat());
          setLoadedSlotsKey(dataKey);
        })
        .catch(e => {
          if (!active) return;
          setError(e.message);
          setLoadedSlotsKey(dataKey);
        });
    };
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    refresh();
    const intervalId = window.setInterval(refreshIfVisible, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [activeCoachId, dataKey, weekOffset]);

  const handleInstrumentPick = ins => {
    setInstrument(ins); setCoachId(''); setConfirmSlot(null);
  };

  const refreshSlots = async (cid) => {
    const d = await api.get(`/parent/book/dates?coachId=${cid}`);
    const currentWeek = new Set(weekDates.map(day => day.iso));
    const dates = (d.dates || []).filter(date => currentWeek.has(date));
    const results = await Promise.all(
      dates.map(date =>
        api.get(`/parent/book/slotsByDate?coachId=${cid}&date=${date}`)
          .then(r => (r.slots || []).map(s => ({ ...s, date, dateLabel: fmtShort(date) })))
          .catch(() => [])
      )
    );
    setAllSlots(results.flat());
  };

  const handleBook = async () => {
    if (!confirmSlot || !coach || !selectedChild) return;
    setBusy(true); setError('');
    try {
      await api.post('/parent/book/slot', {
        childName: selectedChild,
        coachId:   coach.id,
        instrument,
        date:      confirmSlot.date,
        hour:      confirmSlot.hour,
        slotId:    confirmSlot.slotId,
      });
      setConfirmSlot(null);
      await refreshSlots(coach.id);
      api.get('/parent/book/slots').then(d => setRecentBookings(d.recentBookings || [])).catch(() => {});
      setFlash('Booked successfully! Check My Lessons for details.');
      setTimeout(() => setFlash(''), 4000);
    } catch(e) { setError(e.message); setConfirmSlot(null); }
    finally { setBusy(false); }
  };

  const handleRequestSchedule = async () => {
    if (!requestSlot || !coach || !requestSlot.requestedFor) return;
    setRequestBusy(true);
    setError('');
    try {
      const result = await api.post('/parent/book/schedule-requests', {
        coachId: coach.id,
        instrument,
        requestedFor: requestSlot.requestedFor,
        date: requestSlot.date,
        startTime: requestSlot.startTime
      });
      setScheduleRequests(current => [result.request, ...current]);
      setRequestSlot(null);
      setFlash(`Request sent! ${requestSlot.requestedFor}'s teacher will review it.`);
      setTimeout(() => setFlash(''), 4000);
    } catch (e) {
      setError(e.message);
    } finally {
      setRequestBusy(false);
    }
  };

  const openScheduleRequest = slot => {
    if (!selectedChild) {
      setError('Add and select a child before requesting a schedule.');
      return;
    }
    setRequestSlot({ ...slot, requestedFor: selectedChild });
  };

  const pageHeader = (
    <div className="pb__pagehead">
      <div>
        <h1>Book a Session</h1>
        <p className="pp__sub">
          {bookingMode === 'solo'
            ? 'Choose a child, pick an instrument, and confirm the booking.'
            : 'Send a band booking inquiry directly to the studio for approval.'}
        </p>
      </div>
      {bookingMode === 'solo' && (
        <button type="button" className="pb__modebtn" onClick={() => setBookingMode('band')}>
          Request a Band Booking
        </button>
      )}
    </div>
  );

  if (bookingMode === 'band') {
    return (
      <div className="pp">
        {pageHeader}
        <BandBookingRequest
          requesterRole="parent"
          requesterName={requesterName}
          onBack={() => setBookingMode('solo')}
        />
      </div>
    );
  }

  return (
    <div className="pp">
      {pageHeader}

      {error && <p className="pp__alert">{error}</p>}
      {flash && <p className="pb__flash" role="status" aria-live="polite">{flash}</p>}

      {/* Confirm overlay */}
      {confirmSlot && coach && (
        <BookConfirm
          slot={confirmSlot}
          instrument={instrument}
          coach={coach}
          selectedChild={selectedChild}
          busy={busy}
          onConfirm={handleBook}
          onCancel={() => setConfirmSlot(null)}
        />
      )}
      {requestSlot && coach && (
        <ScheduleRequestModal
          request={requestSlot}
          coachName={coach.name}
          instrument={instrument}
          requestedFor={requestSlot.requestedFor}
          busy={requestBusy}
          onCancel={() => setRequestSlot(null)}
          onSubmit={handleRequestSchedule}
        />
      )}

      {/* ── Step 1 — Who is it for? ── */}
      <div className="pb__stepbox">
        <div className="pb__stephead">
          <div className="pb__stepnum">1</div>
          <div className="pb__steptitleblock">
            <span className="pb__steplabel">Who is it for?</span>
            <span className="pb__stepsub">Select the child who will take the lesson.</span>
          </div>
        </div>
        <div className="pb__childpills">
          {children.length === 0 && <p className="pp__muted">No children added yet. Go to My Children to add one.</p>}
          {children.map(c => (
            <button key={c.id}
              className={`pb__childpill ${selectedChild === c.name ? 'on' : ''}`}
              onClick={() => { setSelectedChild(c.name); setConfirmSlot(null); }}>
              <span className="pb__childavatar" style={{ background: childColor(c.name) }}>{initials(c.name)}</span>
              {c.name.split(' ')[0]}
              {selectedChild === c.name && <span className="pb__checkmark">✓</span>}
            </button>
          ))}
        </div>
      </div>

      {/* ── Step 2 — Pick an Instrument ── */}
      <div className="pb__stepbox">
        <div className="pb__stephead">
          <div className="pb__stepnum">2</div>
          <div className="pb__steptitleblock">
            <span className="pb__steplabel">Pick an Instrument</span>
            <span className="pb__stepsub">We'll match your child with the right teacher automatically.</span>
          </div>
        </div>
        <div className="pb__inspills">
          {availableInstruments.map(ins => (
            <button key={ins}
              className={`pb__inspill ${instrument === ins ? 'on' : ''}`}
              onClick={() => handleInstrumentPick(ins)}>
              {ins}
            </button>
          ))}
        </div>

        {matchedCoaches.length > 1 ? (
          <div className="pb__teacherrow">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
            <span>Teacher:</span>
            <select className="pb__teacherdrop"
              value={coachId || (coach ? String(coach.id) : '')}
              onChange={e => { setCoachId(e.target.value); setConfirmSlot(null); }}>
              {matchedCoaches.map(c => (
                <option key={c.id} value={String(c.id)}>Teacher {c.name}</option>
              ))}
            </select>
          </div>
        ) : matchedCoaches.length === 1 ? (
          <div className="pb__teacherchip">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
            Teacher: <strong>Teacher {coach.name}</strong>
          </div>
        ) : (
          <div className="pb__teacherchip pb__teacherchip--none">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/></svg>
            No teacher available for {instrument} yet.
          </div>
        )}
      </div>

      {/* ── Step 3 — Pick a Schedule ── */}
      <div className="pb__stepbox">
        <div className="pb__stephead">
          <div className="pb__stepnum">3</div>
          <div className="pb__steptitleblock">
            <span className="pb__steplabel">Pick a Schedule</span>
            <span className="pb__stepsub">Book an available slot or request a new time from the teacher.</span>
          </div>
        </div>

        <BookingCalendar
          weekDates={weekDates}
          weekOffset={weekOffset}
          onShiftWeek={setWeekOffset}
          slots={coach ? allSlots : []}
          requests={coach ? scheduleRequests : []}
          canRequest={Boolean(coach && selectedChild && !bookingDataLoading)}
          canBook={Boolean(coach && selectedChild && !bookingDataLoading)}
          loading={bookingDataLoading}
          hint={!selectedChild
            ? 'Add and select a child before requesting a schedule.'
            : 'Choose a teacher to view available times or request a schedule.'}
          onBook={slot => setConfirmSlot({ ...slot, instrument })}
          onRequest={openScheduleRequest}
        />
      </div>

      {/* Recent requests */}
      {recentBookings.length > 0 && (
        <div className="pb__recentpanel">
          <div className="pb__recenttitle">Recent requests</div>
          {recentBookings.map(r => (
            <div key={r.id} className="pb__recentrow">
              <span style={{ color: '#1c2456' }}>{r.studentName} · {r.instruments?.[0] || 'Drums'} · {r.date}</span>
              <span className={`pb__recentbadge pb__recentbadge--${r.status}`}>
                {r.status === 'scheduled' ? 'Approved' : r.status === 'completed' ? 'Completed' : 'Pending'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
