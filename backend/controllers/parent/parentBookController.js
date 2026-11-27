const svc        = require('../../services/parent/parentBookService');
const studentSvc = require('../../services/student/bookService');
const bandBookingService = require('../../services/admin/bandBookingService');
const scheduleRequestService = require('../../services/coach/coachScheduleRequestService');
const wrap = fn => async (req,res,next) => { try { res.json({ success:true,...(await fn(req)) }); } catch(e){ next(e); } };

exports.getSlots  = wrap(async req => svc.getSlots(req.user.id));
exports.book      = wrap(async req => svc.book(req.user.id, req.body));

// Reuse student book service — same coach/date/slot endpoints
exports.getCoaches = wrap(async req => ({ coaches: await studentSvc.getCoaches() }));
exports.getDates   = wrap(async req => ({ dates: await studentSvc.getAvailableDates({ coachId: req.query.coachId }) }));
exports.getSlotsByDate = wrap(async req => ({
  slots: await studentSvc.getSlots({ coachId: req.query.coachId, date: req.query.date, studentId: null })
}));

// Book via parent — wraps student book logic but creates/finds child student account
exports.bookSlot  = wrap(async req => svc.bookSlot(req.user.id, req.body));
exports.requestBandBooking = wrap(async req =>
  bandBookingService.requestByParent(req.user.id, req.body)
);
exports.getScheduleRequests = wrap(async req =>
  scheduleRequestService.listForRequester(req.user.id, 'parent', req.query.coachId)
);
exports.requestSchedule = wrap(async req =>
  scheduleRequestService.requestByParent(req.user.id, req.body)
);
