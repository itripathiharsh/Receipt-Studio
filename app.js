(() => {
  const CURRENT_KEY = 'receipt-studio-current-v1';
  const DOCS_KEY = 'receipt-studio-documents-v1';
  const ACTIVE_KEY = 'receipt-studio-active-v1';
  const BUSINESS_PROFILES_KEY = 'receipt-studio-business-profiles-v1';
  const ACTIVE_BUSINESS_KEY = 'receipt-studio-active-business-v1';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const today = () => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  function businessKey(name) {
    return String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function getBusinessProfiles() {
    try {
      const value = JSON.parse(localStorage.getItem(BUSINESS_PROFILES_KEY));
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function getBusinessProfile(key) {
    return key ? getBusinessProfiles()[key] || null : null;
  }

  function activeBusinessProfile() {
    const key = localStorage.getItem(ACTIVE_BUSINESS_KEY) || '';
    return { key, profile: getBusinessProfile(key) };
  }

  const defaultState = (number = '001') => {
    const { key, profile } = activeBusinessProfile();
    const signatureMode = ['upload', 'type', 'draw'].includes(profile?.signatureMode) ? profile.signatureMode : 'upload';
    return {
      seller: { name: '', address: '', phone: '', ...(profile?.seller || {}) },
      buyer: '', invoiceNumber: number, date: today(), received: '0',
      terms: 'Goods once sold will not be taken back or exchanged\nAll disputes are subject to [CITY] jurisdiction only',
      signatory: profile?.signatory || '', background: '/assets/invoice-background.png', signature: profile?.signature || '',
      signatureMode, signatureText: profile?.signatureText || '', drawnSignature: profile?.drawnSignature || '',
      businessProfileKey: key, signatureOwnerKey: profile?.signatureOwnerKey || key,
      items: [{ description: '', quantity: '1 PCS', rate: '0' }]
    };
  };

  let state = readCurrent();
  let activeDocId = localStorage.getItem(ACTIVE_KEY);
  let deferredInstallPrompt = null;
  let saveTimer = 0;
  let toastTimer = 0;
  let showAllDocs = false;
  let editingBusinessName = false;
  let businessNameEditFromKey = '';

  function readCurrent() {
    try {
      const stored = JSON.parse(localStorage.getItem(CURRENT_KEY));
      if (!stored || typeof stored !== 'object') return defaultState();
      const base = defaultState(stored.invoiceNumber || '001');
      const seller = { ...base.seller, ...(stored.seller || {}) };
      const activeProfile = activeBusinessProfile().profile;
      if (activeProfile?.seller) {
        for (const key of ['name', 'address', 'phone']) {
          if (!String(seller[key] || '').trim()) seller[key] = activeProfile.seller[key] || '';
        }
      }
      const current = {
        ...base,
        ...stored,
        seller,
        items: Array.isArray(stored.items) && stored.items.length ? stored.items : base.items,
        background: !stored.background || ['/assets/heritage-watermark.svg', '/assets/receipt-watermark.png'].includes(stored.background)
          ? '/assets/invoice-background.png'
          : stored.background
      };
      current.businessProfileKey = stored.businessProfileKey || businessKey(seller.name);
      current.signatureOwnerKey = stored.signatureOwnerKey || (current.signature || current.drawnSignature || current.signatureText
        ? businessKey(seller.name)
        : current.businessProfileKey);
      return current;
    } catch {
      return defaultState();
    }
  }

  function getDocs() {
    try {
      const value = JSON.parse(localStorage.getItem(DOCS_KEY));
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function putDocs(docs) {
    try {
      localStorage.setItem(DOCS_KEY, JSON.stringify(docs));
      return true;
    } catch {
      showToast('Storage is full. Try a smaller background image.');
      return false;
    }
  }

  // Remember which saved invoice the current draft belongs to, so a reload
  // followed by "Save" updates it instead of creating a copy.
  function setActiveDoc(id) {
    activeDocId = id;
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id);
      else localStorage.removeItem(ACTIVE_KEY);
      localStorage.setItem(CURRENT_KEY, JSON.stringify(state));
    } catch {
      showToast('Storage is full. Try a smaller background image.');
    }
  }

  function rememberBusinessProfile(key = state.businessProfileKey || businessKey(state.seller.name)) {
    if (!key) return;
    const profiles = getBusinessProfiles();
    const saved = profiles[key] || {};
    const profile = {
      ...saved,
      seller: { ...state.seller, name: state.seller.name.trim() || saved.seller?.name || '' },
      signatory: state.signatory || ''
    };
    const hasSignature = Boolean(state.signature || state.drawnSignature || state.signatureText.trim());
    if (state.signatureOwnerKey === key || (!state.signatureOwnerKey && !hasSignature)) {
      profile.signatureMode = state.signatureMode;
      profile.signatureText = state.signatureText || '';
      profile.signature = state.signature || '';
      profile.drawnSignature = state.drawnSignature || '';
      profile.signatureOwnerKey = key;
    }
    profiles[key] = profile;
    try {
      localStorage.setItem(BUSINESS_PROFILES_KEY, JSON.stringify(profiles));
      localStorage.setItem(ACTIVE_BUSINESS_KEY, key);
      state.businessProfileKey = key;
    } catch {
      showToast('Business details could not be saved on this device.');
    }
  }

  function applyBusinessProfile(key, profile, typedName = '') {
    state.seller = {
      name: typedName || profile.seller?.name || '',
      address: profile.seller?.address || '',
      phone: profile.seller?.phone || ''
    };
    state.signatory = profile.signatory || '';
    state.signatureMode = ['upload', 'type', 'draw'].includes(profile.signatureMode) ? profile.signatureMode : 'upload';
    state.signatureText = profile.signatureText || '';
    state.signature = profile.signature || '';
    state.drawnSignature = profile.drawnSignature || '';
    state.businessProfileKey = key;
    state.signatureOwnerKey = profile.signatureOwnerKey || key;
    localStorage.setItem(ACTIVE_BUSINESS_KEY, key);
  }

  function syncBusinessProfileFields(caretPosition) {
    const fields = {
      'seller.name': state.seller.name,
      'seller.address': state.seller.address,
      'seller.phone': state.seller.phone,
      signatory: state.signatory,
      signatureText: state.signatureText
    };
    for (const [path, value] of Object.entries(fields)) {
      const field = $(`[data-field="${path}"]`);
      if (field) field.value = value || '';
    }
    renderSignatureControls();
    renderInvoice();
    const nameField = $('[data-field="seller.name"]');
    if (nameField && Number.isInteger(caretPosition)) {
      nameField.focus();
      const position = Math.min(caretPosition, nameField.value.length);
      nameField.setSelectionRange(position, position);
    }
  }

  function finishBusinessNameEdit() {
    const key = businessKey(state.seller.name);
    state.businessProfileKey = key;
    editingBusinessName = false;
    businessNameEditFromKey = '';
    if (key) rememberBusinessProfile(key);
    else localStorage.removeItem(ACTIVE_BUSINESS_KEY);
    queueSave();
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function money(value) {
    const number = Number.isFinite(Number(value)) ? Number(value) : 0;
    return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(number);
  }

  function rupees(value) { return `₹ ${money(value)}`; }

  function numericQuantity(value) {
    const match = String(value ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) || 0 : 0;
  }

  function itemAmount(item) {
    return numericQuantity(item.quantity) * (Number.parseFloat(item.rate) || 0);
  }

  function totals(forState = state) {
    const quantity = (forState.items || []).reduce((sum, item) => sum + numericQuantity(item.quantity), 0);
    const amount = (forState.items || []).reduce((sum, item) => sum + itemAmount(item), 0);
    const received = Math.max(0, Number.parseFloat(forState.received) || 0);
    return { quantity, amount, received, due: Math.max(0, amount - received) };
  }

  function formatDate(value) {
    if (!value) return '—';
    const [year, month, day] = String(value).split('-');
    return year && month && day ? `${day}/${month}/${year}` : value;
  }

  function setByPath(object, path, value) {
    const parts = path.split('.');
    const last = parts.pop();
    const target = parts.reduce((item, key) => item[key], object);
    target[last] = value;
  }

  function restoreSignatureCanvas() {
    const canvas = $('#signatureCanvas');
    const context = canvas.getContext('2d');
    const drawRevision = Number(canvas.dataset.drawRevision || 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.drawnSignature) return;
    const savedDrawing = state.drawnSignature;
    const image = new Image();
    image.onload = () => {
      if (state.signatureMode !== 'draw' || state.drawnSignature !== savedDrawing || Number(canvas.dataset.drawRevision || 0) !== drawRevision) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = savedDrawing;
  }

  function renderSignatureControls() {
    $('#signatureUploadButton').innerHTML = `${state.signature ? 'Replace signature' : 'Choose signature'} <span>↗</span>`;
    $('[data-remove="signature"]').hidden = !state.signature;
    $$('[data-signature-mode]').forEach(button => {
      const selected = button.dataset.signatureMode === state.signatureMode;
      button.setAttribute('aria-pressed', String(selected));
    });
    $('#signatureUploadPanel').hidden = state.signatureMode !== 'upload';
    $('#signatureTypePanel').hidden = state.signatureMode !== 'type';
    $('#signatureDrawPanel').hidden = state.signatureMode !== 'draw';
    $('#signatureCanvasHint').textContent = state.drawnSignature ? 'Signature saved to your bill.' : 'Draw with your finger, mouse, or stylus.';
    if (state.signatureMode === 'draw') restoreSignatureCanvas();
  }

  function renderForm() {
    $$('[data-field]').forEach(input => {
      const path = input.dataset.field;
      const value = path.includes('.') ? path.split('.').reduce((obj, part) => obj?.[part], state) : state[path];
      if (input.type !== 'file') input.value = value ?? '';
    });
    $('#lineItemsEditor').innerHTML = (state.items || []).map((item, index) => `
      <div class="item-row">
        <input data-item-index="${index}" data-item-key="description" aria-label="Item description ${index + 1}" placeholder="Item or service" value="${escapeHtml(item.description)}">
        <input data-item-index="${index}" data-item-key="quantity" aria-label="Quantity ${index + 1}" inputmode="decimal" placeholder="1 PCS" value="${escapeHtml(item.quantity)}">
        <input data-item-index="${index}" data-item-key="rate" aria-label="Rate in rupees ${index + 1}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0" value="${escapeHtml(item.rate)}">
        <button class="remove-line" data-remove-item="${index}" aria-label="Remove item ${index + 1}" title="Remove item">×</button>
      </div>`).join('');
    $('#backgroundUploadButton').innerHTML = `${state.background && state.background !== '/assets/invoice-background.png' ? 'Replace image' : 'Choose image'} <span>↗</span>`;
    $('[data-remove="background"]').hidden = !state.background || state.background === '/assets/invoice-background.png';
    renderSignatureControls();
    $('#editorNumber').textContent = state.invoiceNumber ? `INVOICE #${state.invoiceNumber}` : 'NEW DOCUMENT';
    renderInvoice();
  }

  function renderInvoice() {
    const sellerName = state.seller.name.trim() || 'Your Business Name';
    const buyerName = state.buyer.trim() || 'Customer name';
    const total = totals();
    $('#previewSeller').textContent = sellerName;
    $('#previewAddress').textContent = state.seller.address.trim() || 'Business address';
    $('#previewPhone').textContent = state.seller.phone.trim() || '—';
    $('#previewBuyer').textContent = buyerName;
    $('#previewInvoiceNo').textContent = state.invoiceNumber || '—';
    $('#previewDate').textContent = formatDate(state.date);
    $('#previewQty').textContent = money(total.quantity);
    $('#previewTotal').textContent = rupees(total.amount);
    $('#previewReceived').textContent = rupees(total.received);
    $('#previewDue').textContent = rupees(total.due);
    $('#previewSignatory').textContent = state.signatory.trim() || sellerName;

    const background = $('#previewBackground');
    background.style.backgroundImage = `url("${state.background || '/assets/invoice-background.png'}")`;
    $('#previewItems').innerHTML = (state.items || []).map((item, index) => `
      <tr><td>${index + 1}</td><td>${escapeHtml(item.description || '')}</td><td>${escapeHtml(item.quantity || '')}</td><td>${money(Number.parseFloat(item.rate) || 0)}</td><td>${money(itemAmount(item))}</td></tr>`).join('');

    const terms = String(state.terms || '').split(/\r?\n/).map(term => term.trim()).filter(Boolean);
    $('#previewTerms').innerHTML = terms.length ? terms.map(term => `<li>${escapeHtml(term)}</li>`).join('') : '';
    const typedSignature = $('#previewTypedSignature');
    const typedName = state.signatureText.trim() || (state.signatureMode === 'type' ? state.signatory.trim() : '');
    const currentBusinessKey = businessKey(state.seller.name);
    const signatureBelongsToBusiness = !state.signatureOwnerKey || state.signatureOwnerKey === currentBusinessKey;
    typedSignature.textContent = typedName;
    typedSignature.hidden = state.signatureMode !== 'type' || !typedName || !signatureBelongsToBusiness;
    const signature = $('#previewSignature');
    const signatureImage = state.signatureMode === 'draw' ? state.drawnSignature : state.signature;
    signature.hidden = state.signatureMode === 'type' || !signatureImage || !signatureBelongsToBusiness;
    if (signatureImage) signature.src = signatureImage;
    $('#saveStatus').textContent = 'All changes saved';
  }

  function saveCurrent() {
    try {
      localStorage.setItem(CURRENT_KEY, JSON.stringify(state));
      if (activeDocId) {
        const docs = getDocs();
        const index = docs.findIndex(doc => doc.id === activeDocId);
        if (index >= 0) {
          docs[index] = { ...docs[index], state: structuredClone(state), savedAt: new Date().toISOString() };
          putDocs(docs);
        }
      }
      $('#saveStatus').textContent = 'All changes saved';
    } catch {
      $('#saveStatus').textContent = 'Could not save';
    }
  }

  function queueSave() {
    $('#saveStatus').textContent = 'Saving…';
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveCurrent, 220);
  }

  function saveDocument(quiet = false) {
    if (editingBusinessName) finishBusinessNameEdit();
    if (state.seller.name.trim()) rememberBusinessProfile(businessKey(state.seller.name));
    const docs = getDocs();
    const now = new Date().toISOString();
    if (activeDocId) {
      const index = docs.findIndex(doc => doc.id === activeDocId);
      if (index >= 0) docs[index] = { ...docs[index], state: structuredClone(state), savedAt: now };
      else docs.unshift({ id: activeDocId, state: structuredClone(state), savedAt: now });
    } else {
      setActiveDoc(window.crypto?.randomUUID?.() || `doc-${Date.now()}-${Math.random().toString(16).slice(2)}`);
      docs.unshift({ id: activeDocId, state: structuredClone(state), savedAt: now });
    }
    if (!putDocs(docs)) return false;
    saveCurrent();
    renderDashboard();
    if (!quiet) showToast('Invoice draft saved on this device.');
    return true;
  }

  function nextInvoiceNumber() {
    const values = getDocs().map(doc => Number.parseInt(doc.state?.invoiceNumber, 10)).filter(Number.isFinite);
    const current = Number.parseInt(state.invoiceNumber, 10);
    return String(Math.max(0, ...values, Number.isFinite(current) ? current : 0) + 1).padStart(3, '0');
  }

  function calculateDoc(doc) {
    const stateForDoc = doc.state || {};
    const sum = totals({ ...stateForDoc, items: stateForDoc.items || [] });
    return sum;
  }

  function renderDashboard() {
    const docs = getDocs().sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
    const combined = docs.reduce((sum, doc) => {
      const result = calculateDoc(doc);
      sum.billed += result.amount;
      sum.due += result.due;
      return sum;
    }, { billed: 0, due: 0 });
    $('#statCount').textContent = String(docs.length);
    $('#statBilled').textContent = rupees(combined.billed);
    $('#statDue').textContent = rupees(combined.due);
    $('.status-pill').innerHTML = `<i></i> ${combined.due > 0 ? 'Payment pending' : 'Up to date'}`;
    $('#recentRows').innerHTML = (showAllDocs ? docs : docs.slice(0, 6)).map(doc => {
      const docState = doc.state || {};
      const amount = calculateDoc(doc);
      const status = amount.amount > 0 && amount.due <= 0 ? 'Paid' : (amount.received > 0 ? 'Part paid' : 'Draft');
      const buyer = docState.buyer || 'Untitled customer';
      const initials = buyer.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || '—';
      return `<div class="recent-row" data-open-doc="${escapeHtml(doc.id)}" role="button" tabindex="0" aria-label="Open invoice ${escapeHtml(docState.invoiceNumber || '')}">
        <div class="invoice-cell"><strong>#${escapeHtml(docState.invoiceNumber || '—')}</strong></div>
        <div class="client-cell"><span class="client-initial">${escapeHtml(initials)}</span><span class="client-name">${escapeHtml(buyer)}</span></div>
        <div class="date-cell">${escapeHtml(formatDate(docState.date))}</div>
        <strong class="amount-cell">${rupees(amount.amount)}</strong>
        <span class="status-cell row-status ${status === 'Draft' ? 'is-due' : ''}">${status}</span>
        <button class="row-delete" data-delete-doc="${escapeHtml(doc.id)}" aria-label="Delete invoice ${escapeHtml(docState.invoiceNumber || '')}" title="Delete invoice">×</button>
      </div>`;
    }).join('');
    $('#emptyState').hidden = docs.length > 0;
    $$('.recent-table-head').forEach(head => { head.hidden = docs.length === 0; });
    $('#viewAllButton').hidden = docs.length < 7;
    $('#viewAllButton').innerHTML = showAllDocs ? 'Show recent <span>↗</span>' : 'View all <span>↗</span>';
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  function openView(viewName) {
    const isEditor = viewName === 'editor';
    $('#dashboardView').hidden = isEditor;
    $('#editorView').hidden = !isEditor;
    $('#crumbCurrent').textContent = isEditor ? 'New invoice' : 'Overview';
    $$('.nav-item').forEach(button => button.classList.toggle('is-active', button.dataset.view === (isEditor ? 'editor' : 'dashboard')));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startNewInvoice() {
    if (editingBusinessName) finishBusinessNameEdit();
    if (state.seller.name.trim()) rememberBusinessProfile(businessKey(state.seller.name));
    state = defaultState(nextInvoiceNumber());
    setActiveDoc(null);
    renderForm();
    $('.workspace-grid').classList.remove('mobile-show-preview');
    $$('.mobile-tab').forEach(tab => tab.classList.toggle('is-active', tab.dataset.mobilePane === 'edit'));
    openView('editor');
  }

  function openDocument(id) {
    const doc = getDocs().find(item => item.id === id);
    if (!doc) return;
    const base = defaultState(doc.state?.invoiceNumber || '001');
    state = {
      ...base,
      ...doc.state,
      seller: { ...base.seller, ...(doc.state?.seller || {}) },
      items: Array.isArray(doc.state?.items) && doc.state.items.length ? doc.state.items : base.items
    };
    state.businessProfileKey = doc.state?.businessProfileKey || businessKey(state.seller.name);
    state.signatureOwnerKey = doc.state?.signatureOwnerKey || (state.signature || state.drawnSignature || state.signatureText
      ? businessKey(state.seller.name)
      : state.businessProfileKey);
    if (state.businessProfileKey) rememberBusinessProfile(state.businessProfileKey);
    setActiveDoc(doc.id);
    renderForm();
    $('.workspace-grid').classList.remove('mobile-show-preview');
    $$('.mobile-tab').forEach(tab => tab.classList.toggle('is-active', tab.dataset.mobilePane === 'edit'));
    openView('editor');
  }

  function removeDocument(id) {
    const docs = getDocs().filter(doc => doc.id !== id);
    putDocs(docs);
    if (activeDocId === id) setActiveDoc(null);
    renderDashboard();
    showToast('Invoice removed from this device.');
  }

  function optimizeImage(file, kind) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image'));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('Unsupported image'));
        image.onload = () => {
          const maxWidth = kind === 'background' ? 2200 : 900;
          const maxHeight = kind === 'background' ? 1300 : 600;
          const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (kind === 'background' && file.type === 'image/png') {
            context.fillStyle = '#f7ecd6';
            context.fillRect(0, 0, canvas.width, canvas.height);
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const preserveTransparency = kind === 'signature' && file.type === 'image/png';
          resolve(canvas.toDataURL(preserveTransparency ? 'image/png' : 'image/jpeg', .86));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function downloadPng(canvas) {
    return new Promise((resolve, reject) => {
      const filename = `invoice-${String(state.invoiceNumber || 'draft').replace(/[^a-z0-9_-]+/gi, '-')}.png`;
      const link = document.createElement('a');
      link.download = filename;
      if (canvas.toBlob) {
        canvas.toBlob(blob => {
          if (!blob) { reject(new Error('PNG encoding failed')); return; }
          const url = URL.createObjectURL(blob);
          link.href = url;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          resolve();
        }, 'image/png');
      } else {
        link.href = canvas.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        link.remove();
        resolve();
      }
    });
  }

  async function exportInvoicePng() {
    const button = $('#pngButton');
    const workspace = $('.workspace-grid');
    const mobile = window.matchMedia('(max-width: 760px)').matches;
    const wasPreview = workspace.classList.contains('mobile-show-preview');
    const previousScroll = window.scrollY;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      saveCurrent();
      if (mobile && !wasPreview) workspace.classList.add('mobile-show-preview');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const paper = $('#invoicePaper');
      const rect = paper.getBoundingClientRect();
      if (!rect.width || !rect.height) throw new Error('Invoice preview is not visible');
      const scale = Math.max(1, Math.min(3, 2800 / rect.width, 6000 / rect.height));
      const canvas = await window.html2canvas(paper, {
        scale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: null,
        imageTimeout: 15000,
        logging: false
      });
      await downloadPng(canvas);
      showToast('Invoice PNG downloaded.');
    } catch (error) {
      showToast('Could not create the PNG. Try again.');
    } finally {
      if (mobile && !wasPreview) workspace.classList.remove('mobile-show-preview');
      window.scrollTo(0, previousScroll);
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }

  function bindEvents() {
    $('.side-nav').addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button?.dataset.view === 'dashboard') { renderDashboard(); openView('dashboard'); }
    });
    document.addEventListener('click', event => {
      const newButton = event.target.closest('[data-action="new"]');
      if (newButton) { startNewInvoice(); return; }
      const signatureMode = event.target.closest('[data-signature-mode]');
      if (signatureMode) {
        state.signatureMode = signatureMode.dataset.signatureMode;
        const profileKey = businessKey(state.seller.name);
        if (profileKey) {
          state.businessProfileKey = profileKey;
          state.signatureOwnerKey = profileKey;
        }
        if (state.signatureMode === 'type' && !state.signatureText.trim() && state.signatory.trim()) {
          state.signatureText = state.signatory.trim();
          $('[data-field="signatureText"]').value = state.signatureText;
        }
        if (profileKey) rememberBusinessProfile(profileKey);
        renderForm(); queueSave(); return;
      }
      if (event.target.closest('#clearSignatureButton')) {
        const canvas = $('#signatureCanvas');
        canvas.dataset.drawRevision = String(Number(canvas.dataset.drawRevision || 0) + 1);
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        state.drawnSignature = '';
        state.businessProfileKey = businessKey(state.seller.name);
        state.signatureOwnerKey = state.businessProfileKey;
        if (state.businessProfileKey) rememberBusinessProfile(state.businessProfileKey);
        $('#signatureCanvasHint').textContent = 'Draw with your finger, mouse, or stylus.';
        renderInvoice(); queueSave(); return;
      }
      const uploadButton = event.target.closest('[data-upload]');
      if (uploadButton) { document.getElementById(uploadButton.dataset.upload).click(); return; }
      const removeUpload = event.target.closest('[data-remove]');
      if (removeUpload) {
        if (removeUpload.dataset.remove === 'background') state.background = '/assets/invoice-background.png';
        if (removeUpload.dataset.remove === 'signature') {
          state.signature = '';
          state.businessProfileKey = businessKey(state.seller.name);
          state.signatureOwnerKey = state.businessProfileKey;
          if (state.businessProfileKey) rememberBusinessProfile(state.businessProfileKey);
        }
        renderForm(); queueSave(); return;
      }
      const deleteButton = event.target.closest('[data-delete-doc]');
      if (deleteButton) { event.stopPropagation(); removeDocument(deleteButton.dataset.deleteDoc); return; }
      const row = event.target.closest('[data-open-doc]');
      if (row) openDocument(row.dataset.openDoc);
    });

    $('#recentRows').addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open-doc]')) {
        event.preventDefault(); openDocument(event.target.dataset.openDoc);
      }
    });

    $('.editor-column').addEventListener('input', event => {
      const field = event.target.closest('[data-field]');
      if (field) {
        const path = field.dataset.field;
        if (path === 'seller.name') {
          if (!editingBusinessName) {
            businessNameEditFromKey = state.businessProfileKey || businessKey(state.seller.name);
            if (businessNameEditFromKey) rememberBusinessProfile(businessNameEditFromKey);
            editingBusinessName = true;
          }
          const typedName = field.value;
          const nextKey = businessKey(typedName);
          const existingProfile = nextKey && nextKey !== businessNameEditFromKey ? getBusinessProfile(nextKey) : null;
          if (existingProfile) {
            const caretPosition = field.selectionStart;
            applyBusinessProfile(nextKey, existingProfile, typedName);
            editingBusinessName = false;
            businessNameEditFromKey = '';
            syncBusinessProfileFields(caretPosition);
          } else {
            state.seller.name = typedName;
            state.businessProfileKey = nextKey;
            if (nextKey !== businessNameEditFromKey) {
              state.seller.address = '';
              state.seller.phone = '';
              state.signatory = '';
              state.signature = '';
              state.signatureText = '';
              state.drawnSignature = '';
              state.signatureMode = 'upload';
              state.signatureOwnerKey = nextKey;
              syncBusinessProfileFields(field.selectionStart);
            } else {
              renderInvoice();
            }
          }
          queueSave();
          return;
        }
        setByPath(state, path, field.value);
        const profileKey = state.businessProfileKey || businessKey(state.seller.name);
        if (path === 'signatureText') state.signatureOwnerKey = profileKey;
        renderInvoice();
        if (path.startsWith('seller.') || path === 'signatory' || path === 'signatureText') {
          if (profileKey) rememberBusinessProfile(profileKey);
        }
        queueSave();
        return;
      }
      const itemField = event.target.closest('[data-item-index]');
      if (itemField) {
        const index = Number(itemField.dataset.itemIndex);
        if (state.items[index]) state.items[index][itemField.dataset.itemKey] = itemField.value;
        renderInvoice();
        queueSave();
      }
    });

    $('.editor-column').addEventListener('change', event => {
      if (event.target.matches('[data-field="seller.name"]')) finishBusinessNameEdit();
    });

    $('.editor-column').addEventListener('click', event => {
      const remove = event.target.closest('[data-remove-item]');
      if (remove) {
        if (state.items.length === 1) state.items[0] = { description: '', quantity: '1 PCS', rate: '0' };
        else state.items.splice(Number(remove.dataset.removeItem), 1);
        renderForm(); queueSave();
      }
    });

    const signatureCanvas = $('#signatureCanvas');
    const signatureContext = signatureCanvas.getContext('2d');
    let isDrawingSignature = false;
    const canvasPoint = event => {
      const rect = signatureCanvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * (signatureCanvas.width / rect.width),
        y: (event.clientY - rect.top) * (signatureCanvas.height / rect.height)
      };
    };
    const finishSignatureStroke = () => {
      if (!isDrawingSignature) return;
      isDrawingSignature = false;
      if (state.signatureMode !== 'draw') return;
      state.drawnSignature = signatureCanvas.toDataURL('image/png');
      state.businessProfileKey = businessKey(state.seller.name);
      state.signatureOwnerKey = state.businessProfileKey;
      if (state.businessProfileKey) rememberBusinessProfile(state.businessProfileKey);
      $('#signatureCanvasHint').textContent = 'Signature saved to your bill.';
      renderInvoice(); queueSave();
    };
    signatureCanvas.addEventListener('pointerdown', event => {
      if (state.signatureMode !== 'draw') return;
      event.preventDefault();
      isDrawingSignature = true;
      signatureCanvas.dataset.drawRevision = String(Number(signatureCanvas.dataset.drawRevision || 0) + 1);
      signatureCanvas.setPointerCapture(event.pointerId);
      const point = canvasPoint(event);
      signatureContext.beginPath();
      signatureContext.arc(point.x, point.y, 4, 0, Math.PI * 2);
      signatureContext.fillStyle = '#171612';
      signatureContext.fill();
      signatureContext.beginPath();
      signatureContext.moveTo(point.x, point.y);
    });
    signatureCanvas.addEventListener('pointermove', event => {
      if (!isDrawingSignature || state.signatureMode !== 'draw') return;
      event.preventDefault();
      const point = canvasPoint(event);
      signatureContext.lineWidth = 8;
      signatureContext.lineCap = 'round';
      signatureContext.lineJoin = 'round';
      signatureContext.strokeStyle = '#171612';
      signatureContext.lineTo(point.x, point.y);
      signatureContext.stroke();
      signatureContext.beginPath();
      signatureContext.moveTo(point.x, point.y);
    });
    signatureCanvas.addEventListener('pointerup', finishSignatureStroke);
    signatureCanvas.addEventListener('pointercancel', finishSignatureStroke);

    const addItem = () => {
      state.items.push({ description: '', quantity: '1 PCS', rate: '0' });
      renderForm();
      const inputs = $$('#lineItemsEditor input');
      inputs.at(-3)?.focus();
      queueSave();
    };
    $('#addItemButton').addEventListener('click', addItem);
    $('#addLineButton').addEventListener('click', addItem);

    $('#backgroundUpload').addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        state.background = await optimizeImage(file, 'background');
        renderForm(); queueSave(); showToast('Background image added.');
      } catch { showToast('That image could not be opened.'); }
      event.target.value = '';
    });
    $('#signatureUpload').addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        state.signature = await optimizeImage(file, 'signature');
        state.signatureMode = 'upload';
        state.businessProfileKey = businessKey(state.seller.name);
        state.signatureOwnerKey = state.businessProfileKey;
        if (state.businessProfileKey) rememberBusinessProfile(state.businessProfileKey);
        renderForm(); queueSave(); showToast('Signature image added.');
      } catch { showToast('That image could not be opened.'); }
      event.target.value = '';
    });

    $('#backButton').addEventListener('click', () => { renderDashboard(); openView('dashboard'); });
    $('#viewAllButton').addEventListener('click', () => { showAllDocs = !showAllDocs; renderDashboard(); });
    $('#saveButton').addEventListener('click', () => saveDocument());
    $('#pngButton').addEventListener('click', exportInvoicePng);
    $('#printButton').addEventListener('click', () => {
      saveDocument(true);
      window.print();
    });
    $$('.mobile-tab').forEach(tab => tab.addEventListener('click', () => {
      const showPreview = tab.dataset.mobilePane === 'preview';
      $('.workspace-grid').classList.toggle('mobile-show-preview', showPreview);
      $$('.mobile-tab').forEach(item => item.classList.toggle('is-active', item === tab));
    }));
    $('#installButton').addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
      } else {
        showToast('Open your browser menu and choose “Install app” or “Add to Home Screen”.');
      }
    });
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      $('#installButton').hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      $('#installButton').hidden = true;
      showToast('Receipt Studio is installed.');
    });
  }

  function hasCurrentDraft() {
    return Boolean(
      state.seller.name.trim() || state.seller.address.trim() || state.seller.phone.trim() ||
      state.buyer.trim() || state.signatory.trim() || state.signatureText.trim() || state.signature || state.drawnSignature ||
      state.items.some(item => item.description.trim() || numericQuantity(item.quantity) !== 1 || (Number.parseFloat(item.rate) || 0) !== 0)
    );
  }

  $('#installButton').hidden = false;
  if (state.seller.name.trim()) rememberBusinessProfile(businessKey(state.seller.name));
  renderForm();
  renderDashboard();
  bindEvents();
  if (hasCurrentDraft()) openView('editor');

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
