import { formatINR } from './calculations';
import { amountToIndianWords, formatInvoiceDateDDMMYYYY } from './invoicing';
import type {
  InvoiceBilledBySnapshot,
  InvoiceBilledToSnapshot,
  InvoiceLineItem,
  InvoiceStatus,
} from '../types/careflow';

export interface PrintableInvoiceData {
  invoiceNumber: string;
  billDate: string;
  dutyStart: string;
  dutyEnd: string;
  billedBy: InvoiceBilledBySnapshot;
  billedTo: InvoiceBilledToSnapshot;
  lineItems: InvoiceLineItem[];
  totalAmount: number;
  paidAmount: number;
  amountInWords?: string;
  invoiceStatus: InvoiceStatus;
  paidDate?: string;
  paymentMode?: string;
  receivingUpiId?: string;
  receivingAccountName?: string;
  qrCodeDataUrl?: string;
  qrUpiId?: string;
  qrBankName?: string;
  logoDataUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatAddressLines(address: string): string {
  return address
    .split(/\n+/)
    .map((line) => escapeHtml(line.trim()))
    .filter(Boolean)
    .join('<br/>');
}

/**
 * Generates a clean, self-contained A4-printable HTML document closely matching
 * the official Swarali Nursing Services invoice design.
 * Can be opened on any device and printed to A4 PDF or shared via WhatsApp/Email.
 */
export function buildSwaraliInvoiceHtml(invoice: PrintableInvoiceData): string {
  const words = invoice.amountInWords || amountToIndianWords(invoice.totalAmount);
  const balanceDue = Math.max(0, invoice.totalAmount - invoice.paidAmount);
  const logoSrc = invoice.logoDataUrl || invoice.billedBy.logoUrl || '';
  const showLogo = logoSrc.trim().length > 0;
  const rowsHtml = invoice.lineItems
    .map(
      (item) => `
      <tr>
        <td class="svc-col">
          <div class="svc-title">${escapeHtml(item.description)}</div>
          ${item.note ? `<div class="svc-note">${escapeHtml(item.note)}</div>` : ''}
        </td>
        <td class="num-col center">${item.totalDays}</td>
        <td class="num-col right">${escapeHtml(formatINR(item.perDayRate))}</td>
        <td class="num-col right strong">${escapeHtml(formatINR(item.total))}</td>
      </tr>`
    )
    .join('');

  const qrFooterHtml =
    balanceDue > 0 && invoice.qrCodeDataUrl && invoice.qrUpiId
      ? `
    <div class="upi-box">
      <div class="upi-qr">
        <img src="${escapeHtml(invoice.qrCodeDataUrl)}" alt="UPI Payment QR Code" />
      </div>
      <div class="upi-info">
        <div class="upi-heading">Scan &amp; Pay via any UPI App</div>
        <div class="upi-row"><strong>Payee:</strong> ${escapeHtml(invoice.billedBy.name)}</div>
        <div class="upi-row"><strong>UPI ID:</strong> <span class="mono">${escapeHtml(invoice.qrUpiId)}</span>${
          invoice.qrBankName ? ` (${escapeHtml(invoice.qrBankName)})` : ''
        }</div>
        <div class="upi-row"><strong>Amount Due:</strong> <span class="mono strong">${escapeHtml(formatINR(balanceDue))}</span></div>
        <div class="upi-row"><strong>Reference:</strong> Invoice #${escapeHtml(invoice.invoiceNumber)}</div>
      </div>
    </div>`
      : '';

  const paymentSummaryHtml =
    invoice.paidAmount > 0
      ? `
    <div class="settlement-bar">
      <div><strong>Payment Status:</strong> ${escapeHtml(invoice.invoiceStatus)}</div>
      <div><strong>Amount Paid:</strong> ${escapeHtml(formatINR(invoice.paidAmount))}${
        balanceDue > 0 ? ` &nbsp;|&nbsp; <strong>Balance Due:</strong> ${escapeHtml(formatINR(balanceDue))}` : ''
      }</div>
      ${
        invoice.paidDate
          ? `<div><strong>Received On:</strong> ${escapeHtml(formatInvoiceDateDDMMYYYY(invoice.paidDate))}${
              invoice.paymentMode ? ` via ${escapeHtml(invoice.paymentMode)}` : ''
            }${invoice.receivingUpiId ? ` (${escapeHtml(invoice.receivingUpiId)})` : ''}</div>`
          : ''
      }
    </div>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(invoice.billedBy.name)} - Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
<style>
  @page {
    size: A4;
    margin: 12mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body {
    margin: 0;
    padding: 24px;
    background: #f8fafc;
    color: #111827;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  .a4-sheet {
    width: 100%;
    max-width: 794px;
    min-height: 1040px;
    margin: 0 auto;
    background: #ffffff;
    padding: 36px 40px 44px;
    display: flex;
    flex-direction: column;
  }
  .header-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 24px;
    margin-bottom: 24px;
  }
  .brand-title {
    margin: 0 0 18px 0;
    font-size: 27px;
    font-weight: 800;
    letter-spacing: 0.02em;
    color: #6b21a8;
    text-transform: uppercase;
  }
  .meta-table {
    border-collapse: collapse;
    font-size: 13.5px;
    line-height: 1.75;
  }
  .meta-table td {
    padding: 2px 0;
    vertical-align: top;
  }
  .meta-table td.meta-label {
    font-weight: 700;
    color: #111827;
    padding-right: 28px;
    white-space: nowrap;
  }
  .meta-table td.meta-value {
    font-weight: 600;
    color: #111827;
    font-variant-numeric: tabular-nums;
  }
  .logo-box {
    flex-shrink: 0;
    text-align: right;
  }
  .logo-box img {
    max-height: 108px;
    max-width: 170px;
    object-fit: contain;
    display: block;
  }
  .cards-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 22px;
  }
  .info-card {
    background: #f3eefb;
    border-radius: 8px;
    padding: 16px 20px;
    font-size: 13.5px;
    line-height: 1.55;
    color: #1f2937;
  }
  .card-heading {
    margin: 0 0 8px 0;
    font-size: 16px;
    font-weight: 600;
    color: #6b21a8;
  }
  .card-name {
    font-weight: 700;
    color: #111827;
    margin-bottom: 4px;
  }
  .card-line {
    margin-top: 4px;
  }
  .service-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    margin-bottom: 18px;
    font-size: 14px;
  }
  .service-table thead th {
    background: #6d28d9;
    color: #ffffff;
    font-weight: 600;
    padding: 12px 16px;
    text-align: left;
  }
  .service-table thead th:first-child {
    border-top-left-radius: 8px;
  }
  .service-table thead th:last-child {
    border-top-right-radius: 8px;
  }
  .service-table thead th.center {
    text-align: center;
  }
  .service-table thead th.right {
    text-align: right;
  }
  .service-table tbody td {
    background: #f3eefb;
    padding: 14px 16px;
    border-bottom: 1px solid #e9defa;
    color: #111827;
    vertical-align: middle;
  }
  .service-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 8px;
  }
  .service-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 8px;
  }
  .svc-title {
    font-weight: 700;
    font-size: 14.5px;
  }
  .svc-note {
    font-size: 12px;
    color: #4b5563;
    margin-top: 3px;
  }
  .num-col {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .center {
    text-align: center;
  }
  .right {
    text-align: right;
  }
  .strong {
    font-weight: 700;
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .totals-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 24px;
    margin-top: 6px;
  }
  .words-block {
    flex: 1;
    font-size: 13.5px;
    font-weight: 700;
    line-height: 1.5;
    color: #111827;
    padding-top: 8px;
  }
  .total-box {
    min-width: 260px;
    border-top: 1.5px solid #111827;
    border-bottom: 1.5px solid #111827;
    padding: 10px 4px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    font-size: 18px;
    font-weight: 800;
    color: #111827;
    font-variant-numeric: tabular-nums;
  }
  .settlement-bar {
    margin-top: 20px;
    padding: 12px 16px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    border-radius: 8px;
    font-size: 12.5px;
    color: #065f46;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
  }
  .upi-box {
    margin-top: 26px;
    padding: 16px;
    border: 1px solid #ddd6fe;
    background: #faf7ff;
    border-radius: 10px;
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .upi-qr img {
    width: 112px;
    height: 112px;
    display: block;
    border-radius: 6px;
    border: 1px solid #e5e7eb;
    background: #ffffff;
  }
  .upi-heading {
    font-size: 14px;
    font-weight: 700;
    color: #6b21a8;
    margin-bottom: 6px;
  }
  .upi-row {
    font-size: 12.5px;
    color: #1f2937;
    line-height: 1.6;
  }
  .footer-sign {
    margin-top: auto;
    padding-top: 48px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    font-size: 12px;
    color: #6b7280;
  }
  .sign-box {
    text-align: right;
  }
  .sign-line {
    width: 180px;
    border-top: 1px solid #9ca3af;
    margin-left: auto;
    margin-bottom: 6px;
  }
  .sign-label {
    font-weight: 600;
    color: #374151;
  }
  @media print {
    body {
      background: #ffffff;
      padding: 0;
    }
    .a4-sheet {
      max-width: none;
      min-height: 270mm;
      padding: 8mm 6mm;
      box-shadow: none;
    }
  }
</style>
</head>
<body>
  <div class="a4-sheet">
    <div class="header-row">
      <div>
        <h1 class="brand-title">${escapeHtml(invoice.billedBy.name)}</h1>
        <table class="meta-table">
          <tr>
            <td class="meta-label">Bill Date</td>
            <td class="meta-value">${escapeHtml(formatInvoiceDateDDMMYYYY(invoice.billDate))}</td>
          </tr>
          <tr>
            <td class="meta-label">Duty Start</td>
            <td class="meta-value">${escapeHtml(formatInvoiceDateDDMMYYYY(invoice.dutyStart))}</td>
          </tr>
          <tr>
            <td class="meta-label">Duty End</td>
            <td class="meta-value">${escapeHtml(formatInvoiceDateDDMMYYYY(invoice.dutyEnd))}</td>
          </tr>
          <tr>
            <td class="meta-label">Bill Number</td>
            <td class="meta-value">${escapeHtml(invoice.invoiceNumber)}</td>
          </tr>
        </table>
      </div>
      ${
        showLogo
          ? `<div class="logo-box"><img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(invoice.billedBy.name)} logo" /></div>`
          : ''
      }
    </div>

    <div class="cards-grid">
      <div class="info-card">
        <h2 class="card-heading">Billed By</h2>
        <div class="card-name">${escapeHtml(invoice.billedBy.name)}</div>
        <div>${formatAddressLines(invoice.billedBy.address)}</div>
        ${
          invoice.billedBy.email
            ? `<div class="card-line"><strong>Email:</strong> ${escapeHtml(invoice.billedBy.email)}</div>`
            : ''
        }
        ${
          invoice.billedBy.phone
            ? `<div class="card-line"><strong>Phone:</strong> ${escapeHtml(invoice.billedBy.phone)}</div>`
            : ''
        }
      </div>

      <div class="info-card">
        <h2 class="card-heading">Billed To</h2>
        <div class="card-name">${escapeHtml(invoice.billedTo.name)}</div>
        <div>${formatAddressLines(invoice.billedTo.address)}</div>
        ${
          invoice.billedTo.phone
            ? `<div class="card-line"><strong>Phone:</strong> ${escapeHtml(invoice.billedTo.phone)}</div>`
            : ''
        }
      </div>
    </div>

    <table class="service-table">
      <thead>
        <tr>
          <th>Service Provided</th>
          <th class="center">Total Days</th>
          <th class="right">Per Day</th>
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="totals-row">
      <div class="words-block">TOTAL (IN WORDS) : ${escapeHtml(words)}</div>
      <div class="total-box">
        <span>Total (INR)</span>
        <span>${escapeHtml(formatINR(invoice.totalAmount))}</span>
      </div>
    </div>

    ${paymentSummaryHtml}
    ${qrFooterHtml}

    <div class="footer-sign">
      <div>Thank you for trusting ${escapeHtml(invoice.billedBy.name)}.</div>
      <div class="sign-box">
        <div class="sign-line"></div>
        <div class="sign-label">Authorized Signatory</div>
        <div>${escapeHtml(invoice.billedBy.name)}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
