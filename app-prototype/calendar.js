function escapeText(value = '') {
  return String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}
function foldLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  for (const char of line) {
    if (encoder.encode(current + char).length > 75) { parts.push(current); current = ' '; }
    current += char;
  }
  parts.push(current);
  return parts.join('\r\n');
}
export function tourCalendar(tour, now = new Date()) {
  const start = tour.startDate?.slice(0, 10);
  const end = tour.endDate?.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(end || '') || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || end < start) throw new Error('Date del tour non valide.');
  const exclusiveEnd = new Date(`${end}T00:00:00Z`);
  exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
  const description = ['Sardegna Trail Avventura', tour.meeting ? `Ritrovo: ${tour.meeting}` : 'Punto esatto e orario del ritrovo da confermare con STA.', tour.usefulInfo, ...(tour.stays || []).map(stay => `Pernottamento: ${stay.name} — ${stay.address}${stay.phone ? ` — Tel. ${stay.phone}` : ''}`), 'Consulta l’app per avvisi e aggiornamenti. Questa copia nel calendario non si aggiorna automaticamente.'].filter(Boolean).join('\n\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sardegna Trail Avventura//Tour//IT', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:${tour.slug}@app.sardegnatrailavventura`, `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART;VALUE=DATE:${start.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${exclusiveEnd.toISOString().slice(0, 10).replace(/-/g, '')}`, `SUMMARY:${escapeText(tour.name.split(' – ')[0])}`, `LOCATION:${escapeText(tour.startLocation || 'Da confermare con STA')}`, `DESCRIPTION:${escapeText(description)}`, 'END:VEVENT', 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
export function downloadTourCalendar(tour) {
  const url = URL.createObjectURL(new Blob([tourCalendar(tour)], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${tour.slug}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
