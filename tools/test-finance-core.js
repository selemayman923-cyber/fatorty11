const assert=require('node:assert/strict'),core=require('../src/finance-core');
for(const [input,expected] of [['١٬٢٣٤٫٥٠',1234.5],['۱۲۳.۴۵',123.45],['1,234.50',1234.5],['0.01',.01],['100',100]])assert.equal(core.amount(input),expected);
for(const input of ['',null,undefined,'Infinity','NaN','1e3','-1','1,23','1.234','<svg onload=x>',0,-10,Infinity,NaN,.001])assert.equal(core.amount(input),null,String(input));
let roundTrips=0;for(let cents=1;cents<100000;cents+=17){assert.equal(core.amount((cents/100).toFixed(2)),cents/100);roundTrips++;}
assert.equal(core.payrollMonth('٢٠٢٦-١٢'),true);assert.equal(core.payrollMonth('2026-13'),false);assert.equal(core.validDate('2025-02-29'),false);
const schedule=(freq,last,today,anchor=last,lastScheduledFor)=>core.recurringSchedule({freq,lastCreated:last,anchorDate:anchor,lastScheduledFor},today);
assert.deepEqual(schedule('monthly','2027-01-31','2027-02-28'),{due:'2027-02-28',cycle:'2027-02-28'});
assert.deepEqual(schedule('monthly','2027-02-28','2027-03-31','2027-01-31'),{due:'2027-03-31',cycle:'2027-03-31'});
assert.deepEqual(schedule('monthly','2028-01-31','2028-02-29'),{due:'2028-02-29',cycle:'2028-02-29'});
assert.deepEqual(schedule('monthly','2027-01-31','2027-06-10'),{due:'2027-02-28',cycle:'2027-05-31'});
assert.deepEqual(schedule('monthly','2027-06-10','2027-06-30','2027-01-31','2027-05-31'),{due:'2027-06-30',cycle:'2027-06-30'});
assert.equal(schedule('weekly','2026-11-30','2026-12-07').due,'2026-12-07');
assert.equal(schedule('yearly','2024-02-29','2025-02-28').due,'2025-02-28');
console.log('PASS '+roundTrips+' amount round trips, Arabic input, malformed and non-finite amounts, payroll months, calendar recurrence, leap years and missed-cycle policy');
