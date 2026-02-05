function qs(id){return document.getElementById(id)}

const money = (n) => {
  const v = Number.isFinite(n) ? n : Number(n || 0)
  return (Math.round(v * 100) / 100).toFixed(2)
}

function todayISO(){
  const d = new Date()
  const mm = String(d.getMonth()+1).padStart(2,'0')
  const dd = String(d.getDate()).padStart(2,'0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

function yyyymmdd(){
  const d = new Date()
  const mm = String(d.getMonth()+1).padStart(2,'0')
  const dd = String(d.getDate()).padStart(2,'0')
  return `${d.getFullYear()}${mm}${dd}`
}

function randomSuffix(len = 4){
  const chars = '0123456789'
  let out = ''
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}

function ensureDocumentNumbers(){
  const inv = qs('invoiceNumber')
  const rcp = qs('receiptNumber')
  if (inv && !inv.value.trim()) inv.value = `INV-${yyyymmdd()}-${randomSuffix(4)}`
  if (rcp && !rcp.value.trim()) rcp.value = `RCP-${yyyymmdd()}-${randomSuffix(4)}`
}

function addItemRow(item = { description: '', quantity: 1, unitPrice: 0 }){
  const tr = document.createElement('tr')

  tr.innerHTML = `
    <td><input class="itemDesc" type="text" placeholder="Service / product" value="${escapeHtml(item.description)}"></td>
    <td class="num"><input class="itemQty" type="number" inputmode="decimal" step="0.01" min="0" value="${escapeAttr(item.quantity)}"></td>
    <td class="num"><input class="itemPrice" type="number" inputmode="decimal" step="0.01" min="0" value="${escapeAttr(item.unitPrice)}"></td>
    <td class="num"><span class="itemLineTotal">0.00</span></td>
    <td class="num"><button type="button" class="btnIcon" title="Remove">Remove</button></td>
  `

  tr.querySelector('.btnIcon').addEventListener('click', () => {
    tr.remove()
    recalcAndRender()
  })

  for (const sel of ['.itemDesc','.itemQty','.itemPrice']){
    tr.querySelector(sel).addEventListener('input', recalcAndRender)
  }

  qs('itemsBody').appendChild(tr)
  recalcAndRender()
}

function escapeHtml(s){
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}
function escapeAttr(s){
  return String(s ?? '').replace(/"/g, '&quot;')
}

function readItems(){
  const rows = Array.from(qs('itemsBody').querySelectorAll('tr'))
  return rows.map(r => {
    const description = r.querySelector('.itemDesc').value.trim()
    const quantity = Number(r.querySelector('.itemQty').value || 0)
    const unitPrice = Number(r.querySelector('.itemPrice').value || 0)
    return { description, quantity, unitPrice }
  }).filter(it => it.description || it.quantity || it.unitPrice)
}

function calcTotals(items){
  const subtotal = items.reduce((acc, it) => acc + (Number(it.quantity || 0) * Number(it.unitPrice || 0)), 0)
  const taxRate = Number(qs('taxRate').value || 0)
  const discount = Number(qs('discount').value || 0)
  const shipping = Number(qs('shipping').value || 0)
  const taxableBase = Math.max(0, subtotal - discount + shipping)
  const tax = taxableBase * (taxRate / 100)
  const total = taxableBase + tax
  const amountPaid = Number(qs('amountPaid').value || 0)
  const balance = total - amountPaid
  return { subtotal, tax, total, balance, taxRate, discount, shipping, amountPaid }
}

function writeSummary(t){
  qs('sumSubtotal').textContent = money(t.subtotal)
  qs('sumTax').textContent = money(t.tax)
  qs('sumTotal').textContent = money(t.total)
  qs('sumBalance').textContent = money(t.balance)
}

function renderPreview(items, totals){
  const seller = {
    name: qs('sellerName').value.trim(),
    email: qs('sellerEmail').value.trim(),
    phone: qs('sellerPhone').value.trim(),
    address: qs('sellerAddress').value.trim(),
  }
  const buyer = {
    name: qs('buyerName').value.trim(),
    email: qs('buyerEmail').value.trim(),
    address: qs('buyerAddress').value.trim(),
  }

  const invoiceNumber = qs('invoiceNumber').value.trim() || '—'
  const invoiceDate = qs('invoiceDate').value || '—'
  const dueDate = qs('dueDate').value || '—'

  const receiptNumber = qs('receiptNumber').value.trim() || '—'
  const paidDate = qs('paidDate').value || '—'
  const paymentMethod = qs('paymentMethod').value.trim() || '—'

  const notes = qs('notes').value.trim()

  const rows = items.length
    ? items.map(it => `
        <tr>
          <td>${escapeHtml(it.description)}</td>
          <td class="num">${money(Number(it.quantity||0))}</td>
          <td class="num">${money(Number(it.unitPrice||0))}</td>
          <td class="num">${money(Number(it.quantity||0) * Number(it.unitPrice||0))}</td>
        </tr>
      `).join('')
    : `<tr><td colspan="4" class="muted">No items yet.</td></tr>`

  qs('preview').innerHTML = `
    <div class="previewDoc" id="previewDoc">
      <div class="row">
        <div>
          <h2>Invoice</h2>
          <div class="muted">Invoice #: <strong>${escapeHtml(invoiceNumber)}</strong></div>
          <div class="muted">Invoice date: <strong>${escapeHtml(invoiceDate)}</strong></div>
          <div class="muted">Due date: <strong>${escapeHtml(dueDate)}</strong></div>
        </div>
        <div style="text-align:right">
          <div class="muted">Receipt #: <strong>${escapeHtml(receiptNumber)}</strong></div>
          <div class="muted">Paid date: <strong>${escapeHtml(paidDate)}</strong></div>
          <div class="muted">Payment: <strong>${escapeHtml(paymentMethod)}</strong></div>
        </div>
      </div>

      <div class="row">
        <div class="box">
          <div class="muted">Seller</div>
          <div><strong>${escapeHtml(seller.name || '—')}</strong></div>
          <div class="muted">${escapeHtml(seller.email || '')}</div>
          <div class="muted">${escapeHtml(seller.phone || '')}</div>
          <div class="muted" style="white-space:pre-wrap">${escapeHtml(seller.address || '')}</div>
        </div>
        <div class="box">
          <div class="muted">Bill to</div>
          <div><strong>${escapeHtml(buyer.name || '—')}</strong></div>
          <div class="muted">${escapeHtml(buyer.email || '')}</div>
          <div class="muted" style="white-space:pre-wrap">${escapeHtml(buyer.address || '')}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">Qty</th>
            <th class="num">Unit price</th>
            <th class="num">Line total</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>

      <div class="totals">
        <table>
          <tr><td>Subtotal</td><td class="num">${money(totals.subtotal)}</td></tr>
          <tr><td>Discount</td><td class="num">-${money(totals.discount)}</td></tr>
          <tr><td>Shipping / Fees</td><td class="num">${money(totals.shipping)}</td></tr>
          <tr><td>Tax (${money(totals.taxRate)}%)</td><td class="num">${money(totals.tax)}</td></tr>
          <tr class="total"><td>Total</td><td class="num">${money(totals.total)}</td></tr>
          <tr><td>Amount paid</td><td class="num">${money(totals.amountPaid)}</td></tr>
          <tr><td><strong>Balance due</strong></td><td class="num"><strong>${money(totals.balance)}</strong></td></tr>
        </table>
      </div>

      ${notes ? `<div style="margin-top:12px" class="box"><div class="muted">Notes</div><div style="white-space:pre-wrap">${escapeHtml(notes)}</div></div>` : ''}
    </div>
  `
}

function updateLineTotals(){
  const rows = Array.from(qs('itemsBody').querySelectorAll('tr'))
  rows.forEach(r => {
    const qty = Number(r.querySelector('.itemQty').value || 0)
    const price = Number(r.querySelector('.itemPrice').value || 0)
    r.querySelector('.itemLineTotal').textContent = money(qty * price)
  })
}

function getPayload(){
  const items = readItems()
  return {
    seller: {
      name: qs('sellerName').value.trim(),
      email: qs('sellerEmail').value.trim(),
      phone: qs('sellerPhone').value.trim(),
      address: qs('sellerAddress').value.trim(),
    },
    buyer: {
      name: qs('buyerName').value.trim(),
      email: qs('buyerEmail').value.trim(),
      address: qs('buyerAddress').value.trim(),
    },
    invoice: {
      number: qs('invoiceNumber').value.trim(),
      date: qs('invoiceDate').value,
      dueDate: qs('dueDate').value,
      notes: qs('notes').value.trim(),
    },
    receipt: {
      number: qs('receiptNumber').value.trim(),
      paidDate: qs('paidDate').value,
      paymentMethod: qs('paymentMethod').value.trim(),
    },
    items,
    taxRate: Number(qs('taxRate').value || 0),
    discount: Number(qs('discount').value || 0),
    shipping: Number(qs('shipping').value || 0),
    amountPaid: Number(qs('amountPaid').value || 0),
  }
}

async function downloadPdf(kind){
  if (window.location.protocol === 'file:'){
    throw new Error('You opened index.html directly. Start the Python server (py app.py) and open http://127.0.0.1:5000 instead.')
  }

  const payload = getPayload()
  const url = kind === 'invoice' ? '/api/pdf/invoice' : '/api/pdf/receipt'

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })

  if (!res.ok){
    const t = await res.text().catch(() => '')
    if (res.status === 404){
      throw new Error('PDF endpoint not found (404). Make sure you opened the app from the Python server (http://127.0.0.1:5000), not Live Server.')
    }
    throw new Error(`Server error (${res.status}): ${t || res.statusText}`)
  }

  const blob = await res.blob()
  const dispo = res.headers.get('Content-Disposition') || ''
  const match = /filename="?([^";]+)"?/i.exec(dispo)
  const filename = match?.[1] || (kind === 'invoice' ? 'invoice.pdf' : 'receipt.pdf')

  const a = document.createElement('a')
  const blobUrl = URL.createObjectURL(blob)
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(blobUrl)
}

async function checkServer(){
  const el = qs('serverStatus')
  if (!el) return

  if (window.location.protocol === 'file:'){
    el.textContent = 'Server: OFFLINE (open via Python server, not as a file)'
    el.classList.remove('status--ok')
    el.classList.add('status--bad')
    return
  }

  try{
    const res = await fetch('/api/health', { cache: 'no-store' })
    if (!res.ok) throw new Error(String(res.status))
    el.textContent = 'Server: ONLINE'
    el.classList.remove('status--bad')
    el.classList.add('status--ok')
  }catch{
    el.textContent = 'Server: OFFLINE (start with: py app.py, then open http://127.0.0.1:5000)'
    el.classList.remove('status--ok')
    el.classList.add('status--bad')
  }
}

function recalcAndRender(){
  updateLineTotals()
  const items = readItems()
  const totals = calcTotals(items)
  writeSummary(totals)
  renderPreview(items, totals)
}

function clearAll(){
  for (const id of [
    'sellerName','sellerEmail','sellerPhone','sellerAddress',
    'buyerName','buyerEmail','buyerAddress',
    'invoiceNumber','invoiceDate','dueDate',
    'taxRate','discount','shipping','notes',
    'receiptNumber','paidDate','paymentMethod','amountPaid'
  ]){
    const el = qs(id)
    if (!el) continue
    el.value = ''
  }
  qs('itemsBody').innerHTML = ''
  addItemRow({ description: '', quantity: 1, unitPrice: 0 })
  setDefaultDates()
  ensureDocumentNumbers()
  recalcAndRender()
}

function setDefaultDates(){
  if (!qs('invoiceDate').value) qs('invoiceDate').value = todayISO()
  if (!qs('paidDate').value) qs('paidDate').value = todayISO()
}

function toJsonDownload(filename, obj){
  const text = JSON.stringify(obj, null, 2)
  const blob = new Blob([text], { type: 'application/json' })
  const a = document.createElement('a')
  const blobUrl = URL.createObjectURL(blob)
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(blobUrl)
}

function sanitizeImportedPayload(p){
  if (!p || typeof p !== 'object') throw new Error('Invalid JSON payload')
  const out = {
    seller: p.seller && typeof p.seller === 'object' ? p.seller : {},
    buyer: p.buyer && typeof p.buyer === 'object' ? p.buyer : {},
    invoice: p.invoice && typeof p.invoice === 'object' ? p.invoice : {},
    receipt: p.receipt && typeof p.receipt === 'object' ? p.receipt : {},
    items: Array.isArray(p.items) ? p.items : [],
    taxRate: Number(p.taxRate || 0),
    discount: Number(p.discount || 0),
    shipping: Number(p.shipping || 0),
    amountPaid: Number(p.amountPaid || 0),
  }
  out.items = out.items
    .filter(x => x && typeof x === 'object')
    .map(x => ({
      description: String(x.description || ''),
      quantity: Number(x.quantity || 0),
      unitPrice: Number(x.unitPrice || 0)
    }))
  return out
}

function applyPayload(p){
  qs('sellerName').value = p.seller.name || ''
  qs('sellerEmail').value = p.seller.email || ''
  qs('sellerPhone').value = p.seller.phone || ''
  qs('sellerAddress').value = p.seller.address || ''

  qs('buyerName').value = p.buyer.name || ''
  qs('buyerEmail').value = p.buyer.email || ''
  qs('buyerAddress').value = p.buyer.address || ''

  qs('invoiceNumber').value = p.invoice.number || ''
  qs('invoiceDate').value = p.invoice.date || ''
  qs('dueDate').value = p.invoice.dueDate || ''
  qs('notes').value = p.invoice.notes || ''

  qs('receiptNumber').value = p.receipt.number || ''
  qs('paidDate').value = p.receipt.paidDate || ''
  qs('paymentMethod').value = p.receipt.paymentMethod || ''

  qs('taxRate').value = String(p.taxRate ?? 0)
  qs('discount').value = String(p.discount ?? 0)
  qs('shipping').value = String(p.shipping ?? 0)
  qs('amountPaid').value = String(p.amountPaid ?? 0)

  qs('itemsBody').innerHTML = ''
  if (p.items.length){
    p.items.forEach(it => addItemRow(it))
  } else {
    addItemRow({ description: '', quantity: 1, unitPrice: 0 })
  }

  setDefaultDates()
  ensureDocumentNumbers()
  recalcAndRender()
}

function loadSample(){
  qs('sellerName').value = 'Acme Studio LLC'
  qs('sellerEmail').value = 'billing@acmestudio.com'
  qs('sellerPhone').value = '+1 (555) 010-0200'
  qs('sellerAddress').value = '123 Market Street\nSpringfield, IL 62701'

  qs('buyerName').value = 'Northwind Traders'
  qs('buyerEmail').value = 'ap@northwind.example'
  qs('buyerAddress').value = '456 Commerce Ave\nSeattle, WA 98101'

  qs('invoiceNumber').value = 'INV-1001'
  setDefaultDates()
  qs('dueDate').value = ''

  qs('taxRate').value = '8.25'
  qs('discount').value = '25'
  qs('shipping').value = '0'
  qs('notes').value = 'Payment due within 14 days.\nThank you!'

  qs('receiptNumber').value = 'RCP-9001'
  qs('paymentMethod').value = 'Card'
  qs('amountPaid').value = '0'

  qs('itemsBody').innerHTML = ''
  addItemRow({ description: 'Logo design', quantity: 1, unitPrice: 350 })
  addItemRow({ description: 'Brand guidelines', quantity: 1, unitPrice: 250 })
  addItemRow({ description: 'Website header graphics', quantity: 3, unitPrice: 60 })

  recalcAndRender()
}

function wire(){
  qs('btnAddItem').addEventListener('click', () => addItemRow())
  qs('btnDownloadInvoice').addEventListener('click', async () => {
    try{ await downloadPdf('invoice') }catch(e){ alert(e.message) }
  })
  qs('btnDownloadReceipt').addEventListener('click', async () => {
    try{ await downloadPdf('receipt') }catch(e){ alert(e.message) }
  })
  qs('btnPrint').addEventListener('click', () => window.print())
  qs('btnClear').addEventListener('click', clearAll)
  qs('btnSample').addEventListener('click', loadSample)

  qs('btnSaveJson').addEventListener('click', () => {
    const payload = getPayload()
    const invNo = (payload.invoice?.number || '').trim() || `INV-${yyyymmdd()}-${randomSuffix(4)}`
    toJsonDownload(`invoice-${invNo}.json`, payload)
  })

  qs('btnLoadJson').addEventListener('click', () => qs('fileJson').click())
  qs('fileJson').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    try{
      const text = await file.text()
      const raw = JSON.parse(text)
      const payload = sanitizeImportedPayload(raw)
      applyPayload(payload)
    }catch(err){
      alert(err?.message || 'Could not load JSON')
    } finally {
      e.target.value = ''
    }
  })

  for (const id of ['sellerName','sellerEmail','sellerPhone','sellerAddress','buyerName','buyerEmail','buyerAddress','invoiceNumber','invoiceDate','dueDate','taxRate','discount','shipping','notes','receiptNumber','paidDate','paymentMethod','amountPaid']){
    qs(id).addEventListener('input', recalcAndRender)
    qs(id).addEventListener('change', recalcAndRender)
  }

  addItemRow({ description: '', quantity: 1, unitPrice: 0 })
  setDefaultDates()
  ensureDocumentNumbers()
  recalcAndRender()
  checkServer()
}

document.addEventListener('DOMContentLoaded', wire)
