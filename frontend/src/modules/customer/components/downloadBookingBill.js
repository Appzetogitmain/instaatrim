// "Download Bill" on My Bookings: builds a printable receipt (Summary and Receipt + DrimStyle Terms)
// and downloads it as a PDF file (DrimStyle-Bill-<id>.pdf). If that fails, the print dialog opens instead.
// Amounts are the same rows as the Bill Breakdown on the booking card (BookingsPage → billRows).
import { TERMS_DEFAULTS } from '../../../shared/data/legalDefaults';
import { formatDateKeyFriendly } from '../../../shared/lib/time';

// Terms shown on the receipt (verbatim from DrimStyle Terms & Conditions; full text at /terms)
const RECEIPT_TERMS = [
  'Pricing & Payments',
  'Cancellation & Refunds',
  'Loyalty Rewards & Wallet',
  'Salon Responsibilities',
  'Limitation of Liability',
  'Governing Law & Jurisdiction',
  'Contact Information'
];

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtDateTime = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
};

// b = booking, salon = salon from DB (or null), bill = { rows, totalLabel, paid } from BookingsPage
export const downloadBookingBill = async (b, salon, bill) => {
  const n = (v) => Number(v) || 0;
  const shown = b.billBreakdown?.items || [];
  const items = (b.services || []).map((item, i) => {
    const s = shown.find((x) => x.id && x.id === item.id) || shown[i] || null;
    const unit = s ? n(s.price) + (n(s.offerSavings) > 0 ? n(s.offerCashback) : 0) : n(item.price);
    const qty = n(item.quantity) || 1;
    return { name: item.name || item.title || 'Service', qty, unit, total: unit * qty };
  });

  const info = [
    ['Booking ID', b.id],
    ['Booking Time', fmtDateTime(b.createdAt)],
    ['Appointment', [formatDateKeyFriendly(b.dateKey), b.time].filter(Boolean).join(' at ')],
    ['Customer Name', b.customerName],
    ['Customer Phone', b.customerPhone ? `+91 ${b.customerPhone}` : ''],
    ['Salon Name', b.salonName],
    ['Salon Address', salon?.address || b.address],
    ['Stylist', b.staffName],
    ['Payment Method', b.paymentMethod],
    ['Payment Status', b.paymentStatus],
    ['Transaction ID', b.transactionId],
    ['Booking Status', b.status]
  ].filter(([, v]) => v);

  const terms = TERMS_DEFAULTS.sections.filter((s) => RECEIPT_TERMS.includes(s.title));
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://drimstyle.com';

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>DrimStyle-Bill-${esc(b.id)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1c1917; font-size: 12px; margin: 0; padding: 40px 44px; width: 794px; background: #fff; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .brand { color: #7a1734; font-weight: 700; font-size: 13px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; }
  .info td { padding: 4px 0; vertical-align: top; }
  .info td:first-child { width: 34%; font-weight: 700; }
  .items { margin-top: 16px; }
  .items th { background: #e7e5e4; text-align: left; padding: 7px 8px; font-size: 11.5px; }
  .items td { padding: 7px 8px; border-bottom: 1px solid #e7e5e4; }
  .r, .items th.r { text-align: right; }
  .bill { margin-top: 6px; }
  .bill td { padding: 5px 8px; }
  .bill td:first-child { text-align: right; }
  .bill td:last-child { text-align: right; width: 22%; }
  .total td { background: #e7e5e4; font-weight: 700; font-size: 13px; }
  .terms { margin-top: 22px; font-size: 10.5px; color: #44403c; }
  .terms h2 { font-size: 11.5px; margin: 0 0 6px; color: #1c1917; }
  .terms ol { margin: 0; padding-left: 18px; }
  .terms li { margin-bottom: 4px; }
  .foot { margin-top: 16px; font-size: 10px; color: #78716c; text-align: center; }
</style></head><body>
  <h1>DrimStyle Booking: Summary and Receipt</h1>
  <div class="brand">DrimStyle</div>
  <table class="info">${info.map(([k, v]) => `<tr><td>${esc(k)}:</td><td>${esc(v)}</td></tr>`).join('')}</table>
  <table class="items">
    <tr><th>Item</th><th class="r">Quantity</th><th class="r">Unit Price</th><th class="r">Total Price</th></tr>
    ${items.map((it) => `<tr><td>${esc(it.name)}</td><td class="r">${it.qty}</td><td class="r">₹${it.unit}</td><td class="r">₹${it.total}</td></tr>`).join('')}
  </table>
  <table class="bill">
    ${bill.rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.value)}</td></tr>`).join('')}
    <tr class="total"><td>${esc(bill.totalLabel)}</td><td>₹${esc(bill.paid)}</td></tr>
  </table>
  <div class="terms">
    <h2>Terms &amp; Conditions (${esc(origin)}/terms):</h2>
    <ol>${terms.map((t) => `<li><b>${esc(t.title)}:</b> ${esc(t.body)}</li>`).join('')}</ol>
  </div>
  <div class="foot">This is a computer-generated receipt from DrimStyle.</div>
</body></html>`;

  // Receipt is laid out in an off-screen iframe (own styles, A4 width), then saved as an image PDF
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  const fileName = `DrimStyle-Bill-${b.id}.pdf`;
  try {
    const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
    if (doc.fonts?.ready) await doc.fonts.ready;
    const height = Math.ceil(doc.body.getBoundingClientRect().height); // receipt only, no empty space below
    const canvas = await html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', windowWidth: 794, height, windowHeight: height });
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const pxPerPt = canvas.width / pageW;
    const pagePx = Math.floor(pageH * pxPerPt);
    // long receipts continue on the next A4 page
    for (let y = 0, page = 0; y < canvas.height; y += pagePx, page += 1) {
      const h = Math.min(pagePx, canvas.height - y);
      const part = document.createElement('canvas');
      part.width = canvas.width;
      part.height = h;
      part.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
      if (page > 0) pdf.addPage();
      pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, h / pxPerPt);
    }
    pdf.save(fileName);
    frame.remove();
  } catch (err) {
    // fallback: browser print dialog ("Save as PDF")
    console.error('Bill PDF download failed, opening print instead:', err);
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    const pageTitle = document.title;
    document.title = fileName.replace(/\.pdf$/, '');
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      document.title = pageTitle;
      frame.remove();
    };
    frame.contentWindow.addEventListener('afterprint', () => setTimeout(cleanup, 500));
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(cleanup, 120000);
  }
};
