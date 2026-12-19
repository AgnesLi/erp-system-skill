(() => {
    'use strict';

    const DEFAULT_WAREHOUSE = 'DEFAULT';
    const I18N = window.ERP_I18N || { en: {}, zh: {} };
    const LANG_STORAGE_KEY = 'erp-lang';
    const PAGES = ['dashboard', 'items', 'inventory', 'purchases', 'sales'];

    const state = {
        lang: loadLang(),
        page: 'dashboard',
        itemsMap: new Map(),
        itemPage: 1,
        itemKeyword: '',
        inventoryPage: 1,
        inventoryKeyword: '',
        orderFilters: {
            purchases: { status: '', keyword: '' },
            sales: { status: '', keyword: '' }
        }
    };

    const pageContent = document.getElementById('pageContent');
    const modalRoot = document.getElementById('modalRoot');
    const toastRoot = document.getElementById('toastRoot');

    // ---------- Language ----------
    function loadLang() {
        try {
            const saved = localStorage.getItem(LANG_STORAGE_KEY);
            if (saved === 'en' || saved === 'zh') return saved;
        } catch (e) {
            // Ignore storage failures (private mode / file protocol)
        }
        return 'en';
    }

    function t(key, vars = {}) {
        const dict = I18N[state.lang] || {};
        const fallback = I18N.en || {};
        let text = dict[key];
        if (text == null) text = fallback[key];
        if (text == null) return key;
        return String(text).replace(/\{(\w+)\}/g, (match, name) => (
            Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
        ));
    }

    function applyStaticText() {
        document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
        document.title = t('app.title');
        document.querySelectorAll('[data-i18n]').forEach(el => {
            el.textContent = t(el.dataset.i18n);
        });
        const langBtn = document.getElementById('langBtn');
        if (langBtn) {
            langBtn.title = t('lang.tooltip');
            langBtn.setAttribute('aria-label', t('lang.tooltip'));
        }
    }

    const SERVER_ERROR_RULES = [
        [/^Item SKU already exists: (.+)$/, m => t('error.skuExists', { value: m[1] })],
        [/^Item SKU must not be empty$/, () => t('error.skuEmpty')],
        [/^Item name must not be empty$/, () => t('error.nameEmpty')],
        [/^Item not found: (.+)$/, m => t('error.itemNotFound', { value: m[1] })],
        [/^Item has inventory records and cannot be deleted; clear stock or disable it first: (.+)$/, m => t('error.itemHasInventory', { value: m[1] })],
        [/^Item is referenced by purchase order lines and cannot be deleted: (.+)$/, m => t('error.itemHasPurchase', { value: m[1] })],
        [/^Item is referenced by sales order lines and cannot be deleted: (.+)$/, m => t('error.itemHasSales', { value: m[1] })],
        [/^Request body must not be empty$/, () => t('error.bodyEmpty')],
        [/^Target quantity cannot be negative: (.+)$/, m => t('error.targetNegative', { value: m[1] })],
        [/^Supplier must not be empty$/, () => t('error.supplierEmpty')],
        [/^Customer must not be empty$/, () => t('error.customerEmpty')],
        [/^Purchase order lines must not be empty$/, () => t('error.purchaseLinesEmpty')],
        [/^Sales order lines must not be empty$/, () => t('error.salesLinesEmpty')],
        [/^Purchase order no already exists: (.+)$/, m => t('error.poExists', { value: m[1] })],
        [/^Sales order no already exists: (.+)$/, m => t('error.soExists', { value: m[1] })],
        [/^Purchase order not found: (.+)$/, m => t('error.poNotFound', { value: m[1] })],
        [/^Sales order not found: (.+)$/, m => t('error.soNotFound', { value: m[1] })],
        [/^Purchase quantity must be greater than 0$/, () => t('error.purchaseQtyPositive')],
        [/^Sales quantity must be greater than 0$/, () => t('error.salesQtyPositive')],
        [/^Purchase unit price cannot be negative$/, () => t('error.purchasePriceNegative')],
        [/^Sales unit price cannot be negative$/, () => t('error.salesPriceNegative')],
        [/^Purchase order already received: (.+)$/, m => t('error.poReceived', { value: m[1] })],
        [/^Sales order already shipped: (.+)$/, m => t('error.soShipped', { value: m[1] })],
        [/^Purchase order is cancelled and cannot be received: (.+)$/, m => t('error.poCancelled', { value: m[1] })],
        [/^Sales order is cancelled and cannot ship: (.+)$/, m => t('error.soCancelled', { value: m[1] })],
        [/^Purchase order has no lines and cannot be received: (.+)$/, m => t('error.poNoLines', { value: m[1] })],
        [/^Sales order has no lines and cannot ship: (.+)$/, m => t('error.soNoLines', { value: m[1] })],
        [/^Insufficient stock for itemId=(.+), available=(.+), required=(.+)$/, m => t('error.insufficientStock', { itemId: m[1], available: m[2], required: m[3] })],
        [/^Invalid argument: (.+)$/, m => t('error.invalidArgument', { value: m[1] })],
        [/^Missing required parameter: (.+)$/, m => t('error.missingParam', { value: m[1] })],
        [/^Invalid parameter type: (.+)$/, m => t('error.invalidParamType', { value: m[1] })],
        [/^Malformed request body; please check JSON$/, () => t('error.malformedJson')],
        [/^Validation failed: (.+)$/, m => t('error.validationFailed', { value: m[1] })],
        [/^Internal server error; please contact the administrator$/, () => t('error.internalServer')]
    ];

    function localizeServerError(message) {
        if (state.lang !== 'zh' || typeof message !== 'string') return message;
        for (const [pattern, make] of SERVER_ERROR_RULES) {
            const match = message.match(pattern);
            if (match) return make(match);
        }
        return message;
    }

    // ---------- Utilities ----------
    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function fmtMoney(value) {
        return '$' + Number(value || 0).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function fmtQty(value) {
        return Number(value || 0).toLocaleString('en-US', {
            maximumFractionDigits: 3
        });
    }

    function fmtDate(value) {
        if (!value) return '-';
        if (Array.isArray(value)) {
            const [y, m, d, hh = 0, mm = 0] = value;
            return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        }
        return String(value).replace('T', ' ').slice(0, 16);
    }

    function toast(message, type = 'success') {
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.textContent = message;
        toastRoot.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(-6px)';
            el.style.transition = 'all 0.18s ease';
            setTimeout(() => el.remove(), 200);
        }, 3200);
    }

    async function api(path, options = {}) {
        const opts = { method: options.method || 'GET', ...options };
        if (opts.body && typeof opts.body !== 'string') {
            opts.body = JSON.stringify(opts.body);
            opts.headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        }
        const res = await fetch(path, opts);
        const text = await res.text();
        let data = null;
        if (text) {
            try {
                data = JSON.parse(text);
            } catch (e) {
                data = text;
            }
        }
        if (!res.ok) {
            const rawMessage = (data && typeof data === 'object' && data.message)
                || (typeof data === 'string' && data)
                || t('common.requestFailed', { status: res.status });
            throw new Error(localizeServerError(rawMessage));
        }
        return data;
    }

    function query(params) {
        const search = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
                search.set(key, value);
            }
        });
        const qs = search.toString();
        return qs ? `?${qs}` : '';
    }

    async function loadItems() {
        const data = await api('/api/items?page=1&size=1000');
        const records = Array.isArray(data) ? data : (data.records || []);
        state.itemsMap = new Map(records.map(item => [Number(item.id), item]));
        return records;
    }

    function itemOf(itemId) {
        return state.itemsMap.get(Number(itemId)) || null;
    }

    function itemLabel(itemId) {
        const item = itemOf(itemId);
        return item ? `${item.name} (${item.sku})` : t('common.itemFallback', { id: itemId });
    }

    function itemOptions(selectedId, priceField) {
        const options = Array.from(state.itemsMap.values())
            .sort((a, b) => Number(a.id) - Number(b.id))
            .map(item => {
                const selected = Number(item.id) === Number(selectedId) ? 'selected' : '';
                const price = item[priceField] == null ? 0 : item[priceField];
                return `<option value="${item.id}" data-price="${esc(price)}" ${selected}>${esc(item.name)} (${esc(item.sku)})</option>`;
            });
        return options.join('');
    }

    function setHeader(key) {
        document.getElementById('pageTitle').textContent = t(`page.${key}.title`);
        document.getElementById('pageSubtitle').textContent = t(`page.${key}.subtitle`);
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.page === key);
        });
    }

    function setContent(html) {
        pageContent.innerHTML = html;
    }

    function emptyRow(colspan, text = null) {
        return `<tr><td colspan="${colspan}"><div class="empty-state"><div class="empty-icon">-</div>${esc(text == null ? t('common.noData') : text)}</div></td></tr>`;
    }

    function statusBadge(kind, status) {
        const styleMap = {
            purchase: {
                draft: 'info',
                confirmed: 'warning',
                received: 'success',
                cancelled: 'danger'
            },
            sales: {
                draft: 'info',
                confirmed: 'warning',
                shipped: 'success',
                cancelled: 'danger'
            }
        };
        const known = ['draft', 'confirmed', 'received', 'shipped', 'cancelled'];
        const cls = (styleMap[kind] && styleMap[kind][status]) || '';
        const label = known.includes(status) ? t('status.' + status) : (status || t('status.unknown'));
        return `<span class="badge ${cls}">${esc(label)}</span>`;
    }

    function paginationHtml(data, label) {
        const current = Number(data && data.current) || 1;
        const pages = Math.max(1, Number(data && data.pages) || 1);
        const total = Number(data && data.total) || 0;
        return `
            <div class="pagination">
                <span>${esc(t('common.pagination', { label, total, current, pages }))}</span>
                <div class="pager">
                    <button type="button" class="btn btn-ghost btn-sm" data-pager="prev" ${current <= 1 ? 'disabled' : ''}>${esc(t('common.previous'))}</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-pager="next" ${current >= pages ? 'disabled' : ''}>${esc(t('common.next'))}</button>
                </div>
            </div>`;
    }

    // ---------- Modal ----------
    function showModal(options) {
        const {
            title, content, confirmText = t('common.confirm'), cancelText = t('common.cancel'),
            wide = false, danger = false, onConfirm = null, onMount = null
        } = options;
        modalRoot.innerHTML = `
            <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
                <div class="modal-header">
                    <h3>${esc(title)}</h3>
                    <button type="button" class="modal-close" data-modal-close aria-label="${esc(t('common.close'))}">&times;</button>
                </div>
                <form id="modalForm" novalidate>
                    <div class="modal-body">${content}</div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-ghost" data-modal-close>${esc(cancelText)}</button>
                        ${onConfirm ? `<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="modalSubmit">${esc(confirmText)}</button>` : ''}
                    </div>
                </form>
            </div>`;
        modalRoot.classList.remove('hidden');

        const close = () => {
            modalRoot.classList.add('hidden');
            modalRoot.innerHTML = '';
            modalRoot.onclick = null;
            document.removeEventListener('keydown', onKeydown);
        };
        const onKeydown = e => {
            if (e.key === 'Escape') close();
        };
        document.addEventListener('keydown', onKeydown);
        modalRoot.onclick = e => {
            if (e.target === modalRoot) close();
        };
        modalRoot.querySelectorAll('[data-modal-close]').forEach(btn => {
            btn.addEventListener('click', close);
        });

        const form = modalRoot.querySelector('#modalForm');
        form.addEventListener('submit', async e => {
            e.preventDefault();
            if (!onConfirm) {
                close();
                return;
            }
            const submitBtn = modalRoot.querySelector('#modalSubmit');
            if (submitBtn && submitBtn.disabled) return;
            if (submitBtn) submitBtn.disabled = true;
            try {
                const keepOpen = await onConfirm(form);
                if (keepOpen !== true) close();
            } catch (err) {
                toast(err.message || t('common.operationFailed'), 'error');
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });

        if (typeof onMount === 'function') {
            onMount(modalRoot.querySelector('.modal'), close);
        }
        return { modal: modalRoot.querySelector('.modal'), close };
    }

    // ---------- Routing ----------
    async function navigate(page) {
        if (!PAGES.includes(page)) return;
        state.page = page;
        setHeader(page);
        await renderPage();
    }

    async function renderPage() {
        setContent(`<div class="loading-box">${esc(t('common.loading'))}</div>`);
        try {
            if (state.page === 'dashboard') await renderDashboard();
            else if (state.page === 'items') await renderItems();
            else if (state.page === 'inventory') await renderInventory();
            else if (state.page === 'purchases') await renderOrders('purchases');
            else if (state.page === 'sales') await renderOrders('sales');
        } catch (err) {
            setContent(`<div class="panel"><div class="empty-state"><div class="empty-icon">!</div>${esc(err.message || t('common.failedLoad'))}</div></div>`);
            toast(err.message || t('common.failedLoad'), 'error');
        }
    }

    // ---------- Dashboard ----------
    async function renderDashboard() {
        const [items, invPage, lowStock, purchases, sales] = await Promise.all([
            loadItems(),
            api('/api/inventory?page=1&size=1000'),
            api('/api/inventory/low-stock'),
            api('/api/purchases'),
            api('/api/sales')
        ]);
        const invRecords = Array.isArray(invPage) ? invPage : (invPage.records || []);
        const totalQty = invRecords.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
        const pendingPurchases = purchases.filter(row => ['draft', 'confirmed'].includes(row.status));
        const pendingSales = sales.filter(row => ['draft', 'confirmed'].includes(row.status));
        const pendingCount = pendingPurchases.length + pendingSales.length;

        const lowStockRows = (lowStock || []).slice(0, 6).map(row => {
            const item = itemOf(row.itemId);
            const quantity = Number(row.quantity || 0);
            const safety = Number(row.safetyStock || 0);
            const percent = safety > 0 ? Math.max(0, Math.min(100, quantity / safety * 100)) : 0;
            return `
                <div class="alert-row">
                    <div>
                        <div class="alert-title">${esc(item ? item.name : t('common.itemFallback', { id: row.itemId }))}</div>
                        <div class="alert-desc">${esc(item ? item.sku : '')} - ${esc(row.warehouse || DEFAULT_WAREHOUSE)}</div>
                    </div>
                    <div style="text-align:right">
                        <div><span class="badge danger">${fmtQty(quantity)} / ${fmtQty(safety)}</span></div>
                        <div class="progress warning" style="margin-top:6px"><span style="width:${percent}%"></span></div>
                    </div>
                </div>`;
        }).join('');

        const recentPurchases = purchases.slice(0, 5).map(row => `
            <tr>
                <td><div class="cell-main">${esc(row.poNo)}</div><div class="cell-sub">${esc(row.supplier)}</div></td>
                <td>${statusBadge('purchase', row.status)}</td>
                <td class="num">${fmtMoney(row.totalAmount)}</td>
            </tr>`).join('');

        const recentSales = sales.slice(0, 5).map(row => `
            <tr>
                <td><div class="cell-main">${esc(row.soNo)}</div><div class="cell-sub">${esc(row.customer)}</div></td>
                <td>${statusBadge('sales', row.status)}</td>
                <td class="num">${fmtMoney(row.totalAmount)}</td>
            </tr>`).join('');

        setContent(`
            <div class="stats-grid">
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('dash.totalItems'))}</p><p class="stat-value">${items.length}</p><p class="stat-hint">${esc(t('dash.itemRecordsHint'))}</p></div>
                    <div class="stat-icon">#</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('dash.totalStock'))}</p><p class="stat-value">${fmtQty(totalQty)}</p><p class="stat-hint">${esc(t('dash.inventoryRecordsHint', { count: invRecords.length }))}</p></div>
                    <div class="stat-icon green">I</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('dash.lowStockAlerts'))}</p><p class="stat-value">${(lowStock || []).length}</p><p class="stat-hint">${esc(t('dash.belowSafetyHint'))}</p></div>
                    <div class="stat-icon ${(lowStock || []).length > 0 ? 'red' : 'green'}">!</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('dash.pendingOrders'))}</p><p class="stat-value">${pendingCount}</p><p class="stat-hint">${esc(t('dash.pendingOrdersHint', { purchases: pendingPurchases.length, sales: pendingSales.length }))}</p></div>
                    <div class="stat-icon orange">O</div>
                </div>
            </div>

            <div class="dashboard-grid">
                <div class="panel">
                    <div class="panel-header">
                        <h3>${esc(t('dash.lowStockAlerts'))} <span class="muted">${esc(t('dash.lowStockCondition'))}</span></h3>
                        <button type="button" class="btn btn-ghost btn-sm" id="goInventory">${esc(t('dash.viewInventory'))}</button>
                    </div>
                    ${(lowStock || []).length ? `<div class="alert-list">${lowStockRows}</div>` : `<div class="empty-state"><div class="empty-icon">OK</div>${esc(t('dash.noLowStock'))}</div>`}
                </div>
                <div class="panel">
                    <div class="panel-header"><h3>${esc(t('dash.quickActions'))}</h3></div>
                    <div class="panel-body" style="display:flex;flex-direction:column;gap:10px">
                        <button type="button" class="btn btn-primary" data-go="items">${esc(t('dash.actionItems'))}</button>
                        <button type="button" class="btn btn-ghost" data-go="inventory">${esc(t('dash.actionInventory'))}</button>
                        <button type="button" class="btn btn-ghost" data-go="purchases">${esc(t('dash.actionPurchase'))}</button>
                        <button type="button" class="btn btn-ghost" data-go="sales">${esc(t('dash.actionSales'))}</button>
                    </div>
                </div>
            </div>

            <div class="dashboard-grid">
                <div class="panel">
                    <div class="panel-header">
                        <h3>${esc(t('dash.recentPurchases'))}</h3>
                        <button type="button" class="btn btn-ghost btn-sm" data-go="purchases">${esc(t('dash.allPurchases'))}</button>
                    </div>
                    <div class="table-wrap">
                        <table class="table" style="min-width:420px">
                            <thead><tr><th>${esc(t('dash.orderNoSupplier'))}</th><th>${esc(t('common.status'))}</th><th class="num">${esc(t('common.amount'))}</th></tr></thead>
                            <tbody>${recentPurchases || emptyRow(3, t('dash.noPurchases'))}</tbody>
                        </table>
                    </div>
                </div>
                <div class="panel">
                    <div class="panel-header">
                        <h3>${esc(t('dash.recentSales'))}</h3>
                        <button type="button" class="btn btn-ghost btn-sm" data-go="sales">${esc(t('dash.allSales'))}</button>
                    </div>
                    <div class="table-wrap">
                        <table class="table" style="min-width:420px">
                            <thead><tr><th>${esc(t('dash.orderNoCustomer'))}</th><th>${esc(t('common.status'))}</th><th class="num">${esc(t('common.amount'))}</th></tr></thead>
                            <tbody>${recentSales || emptyRow(3, t('dash.noSales'))}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `);

        pageContent.querySelectorAll('[data-go]').forEach(btn => {
            btn.addEventListener('click', () => navigate(btn.dataset.go));
        });
        const goInventory = pageContent.querySelector('#goInventory');
        if (goInventory) goInventory.addEventListener('click', () => navigate('inventory'));
    }

    // ---------- Items ----------
    async function renderItems() {
        const data = await api('/api/items' + query({
            page: state.itemPage,
            size: 10,
            keyword: state.itemKeyword
        }));
        const records = data.records || [];
        await refreshItemsCacheQuietly();

        const rows = records.map(item => `
            <tr>
                <td><div class="cell-main">${esc(item.sku)}</div><div class="cell-sub">#${item.id}</div></td>
                <td><div class="cell-main">${esc(item.name)}</div><div class="cell-sub">${esc(item.category || t('common.uncategorized'))}</div></td>
                <td>${esc(item.unit || 'pcs')}</td>
                <td class="num">${fmtMoney(item.costPrice)}</td>
                <td class="num">${fmtMoney(item.salePrice)}</td>
                <td>${fmtDate(item.createdAt)}</td>
                <td>
                    <div class="actions">
                        <button type="button" class="btn-link" data-edit-item="${item.id}">${esc(t('common.edit'))}</button>
                        <button type="button" class="btn-link danger" data-delete-item="${item.id}">${esc(t('common.delete'))}</button>
                    </div>
                </td>
            </tr>`).join('');

        setContent(`
            <div class="panel">
                <div class="toolbar">
                    <input class="input" id="itemKeyword" style="width:240px" placeholder="${esc(t('items.searchPlaceholder'))}" value="${esc(state.itemKeyword)}">
                    <button type="button" class="btn btn-ghost" id="itemSearchBtn">${esc(t('common.search'))}</button>
                    <button type="button" class="btn btn-ghost" id="itemResetBtn">${esc(t('common.reset'))}</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="addItemBtn">${esc(t('items.add'))}</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>${esc(t('items.sku'))}</th><th>${esc(t('items.nameCategory'))}</th><th>${esc(t('items.unit'))}</th>
                                <th class="num">${esc(t('items.costPrice'))}</th><th class="num">${esc(t('items.salePrice'))}</th><th>${esc(t('common.createdAt'))}</th><th>${esc(t('common.actions'))}</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(7, t('items.empty'))}</tbody>
                    </table>
                </div>
                ${paginationHtml(data, t('items.pageLabel'))}
            </div>
        `);

        const search = () => {
            state.itemKeyword = pageContent.querySelector('#itemKeyword').value.trim();
            state.itemPage = 1;
            renderPage();
        };
        pageContent.querySelector('#itemSearchBtn').addEventListener('click', search);
        pageContent.querySelector('#itemKeyword').addEventListener('keydown', e => {
            if (e.key === 'Enter') search();
        });
        pageContent.querySelector('#itemResetBtn').addEventListener('click', () => {
            state.itemKeyword = '';
            state.itemPage = 1;
            renderPage();
        });
        pageContent.querySelector('#addItemBtn').addEventListener('click', () => openItemModal(null));
        pageContent.querySelectorAll('[data-edit-item]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = records.find(row => Number(row.id) === Number(btn.dataset.editItem));
                if (item) openItemModal(item);
            });
        });
        pageContent.querySelectorAll('[data-delete-item]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = records.find(row => Number(row.id) === Number(btn.dataset.deleteItem));
                if (item) confirmDeleteItem(item);
            });
        });
        bindPager();
    }

    async function refreshItemsCacheQuietly() {
        try {
            const data = await api('/api/items?page=1&size=1000');
            const records = Array.isArray(data) ? data : (data.records || []);
            state.itemsMap = new Map(records.map(item => [Number(item.id), item]));
        } catch (e) {
            // Cache failure should not block the current page
        }
    }

    function openItemModal(item) {
        const isEdit = !!item;
        const content = `
            <div class="form-grid">
                <div class="form-field">
                    <label>${esc(t('items.sku'))} <span class="req">*</span></label>
                    <input class="input" name="sku" maxlength="64" required value="${esc(item ? item.sku : '')}" placeholder="${esc(t('items.skuPlaceholder'))}">
                </div>
                <div class="form-field">
                    <label>${esc(t('items.itemName'))} <span class="req">*</span></label>
                    <input class="input" name="name" maxlength="128" required value="${esc(item ? item.name : '')}" placeholder="${esc(t('items.namePlaceholder'))}">
                </div>
                <div class="form-field">
                    <label>${esc(t('items.category'))}</label>
                    <input class="input" name="category" maxlength="64" value="${esc(item ? item.category || '' : '')}" placeholder="${esc(t('items.categoryPlaceholder'))}">
                </div>
                <div class="form-field">
                    <label>${esc(t('items.unit'))}</label>
                    <input class="input" name="unit" maxlength="16" value="${esc(item ? item.unit || 'pcs' : 'pcs')}" placeholder="${esc(t('items.unitPlaceholder'))}">
                </div>
                <div class="form-field">
                    <label>${esc(t('items.costPrice'))}</label>
                    <input class="input" name="costPrice" type="number" min="0" step="0.01" value="${item && item.costPrice != null ? esc(item.costPrice) : '0'}">
                </div>
                <div class="form-field">
                    <label>${esc(t('items.salePrice'))}</label>
                    <input class="input" name="salePrice" type="number" min="0" step="0.01" value="${item && item.salePrice != null ? esc(item.salePrice) : '0'}">
                </div>
            </div>`;

        showModal({
            title: isEdit ? t('items.editTitle') : t('items.addTitle'),
            content,
            confirmText: isEdit ? t('items.save') : t('items.create'),
            onConfirm: async form => {
                const payload = {
                    sku: form.elements.sku.value.trim(),
                    name: form.elements.name.value.trim(),
                    category: form.elements.category.value.trim() || null,
                    unit: form.elements.unit.value.trim() || 'pcs',
                    costPrice: form.elements.costPrice.value === '' ? 0 : Number(form.elements.costPrice.value),
                    salePrice: form.elements.salePrice.value === '' ? 0 : Number(form.elements.salePrice.value)
                };
                if (!payload.sku) throw new Error(t('items.errSku'));
                if (!payload.name) throw new Error(t('items.errName'));
                if (payload.costPrice < 0 || payload.salePrice < 0) throw new Error(t('items.errPriceNegative'));
                if (isEdit) {
                    await api(`/api/items/${item.id}`, { method: 'PUT', body: payload });
                    toast(t('items.updated'));
                } else {
                    await api('/api/items', { method: 'POST', body: payload });
                    toast(t('items.created'));
                }
                await renderItems();
            }
        });
    }

    function confirmDeleteItem(item) {
        showModal({
            title: t('items.deleteTitle'),
            content: `<p style="margin:0">${esc(t('items.deleteConfirm', { name: item.name, sku: item.sku }))}</p><p class="form-hint" style="margin:10px 0 0">${esc(t('items.deleteHint'))}</p>`,
            confirmText: t('common.delete'),
            danger: true,
            onConfirm: async () => {
                await api(`/api/items/${item.id}`, { method: 'DELETE' });
                toast(t('items.deleted'));
                await renderItems();
            }
        });
    }

    // ---------- Inventory ----------
    async function renderInventory() {
        const [, data, lowStock] = await Promise.all([
            refreshItemsCacheQuietly(),
            api('/api/inventory' + query({
                page: state.inventoryPage,
                size: 10,
                keyword: state.inventoryKeyword
            })),
            api('/api/inventory/low-stock')
        ]);
        const records = data.records || [];
        const lowIds = new Set((lowStock || []).map(row => Number(row.id)));
        const totalQty = records.reduce((sum, row) => sum + Number(row.quantity || 0), 0);

        const rows = records.map(row => {
            const item = itemOf(row.itemId);
            const isLow = lowIds.has(Number(row.id))
                || (Number(row.safetyStock || 0) > 0 && Number(row.quantity || 0) < Number(row.safetyStock || 0));
            return `
                <tr class="${isLow ? 'row-warning' : ''}">
                    <td>
                        <div class="cell-main">${esc(item ? item.name : t('common.itemFallback', { id: row.itemId }))}</div>
                        <div class="cell-sub">${esc(item ? item.sku : '')} - ${esc(t('common.itemId', { id: row.itemId }))}</div>
                    </td>
                    <td>${esc(row.warehouse || DEFAULT_WAREHOUSE)}</td>
                    <td class="num"><strong>${fmtQty(row.quantity)}</strong></td>
                    <td class="num">${fmtQty(row.safetyStock)}</td>
                    <td>${isLow ? `<span class="badge danger">${esc(t('common.lowStock'))}</span>` : `<span class="badge success">${esc(t('common.sufficient'))}</span>`}</td>
                    <td>${fmtDate(row.updatedAt)}</td>
                    <td>
                        <div class="actions">
                            <button type="button" class="btn-link" data-adjust-item="${row.itemId}" data-warehouse="${esc(row.warehouse || DEFAULT_WAREHOUSE)}" data-current="${esc(row.quantity)}">${esc(t('inventory.adjust'))}</button>
                        </div>
                    </td>
                </tr>`;
        }).join('');

        setContent(`
            <div class="stats-grid">
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('inventory.recordsPage'))}</p><p class="stat-value">${records.length}</p><p class="stat-hint">${esc(t('inventory.totalRecordsHint', { total: Number(data.total || 0) }))}</p></div>
                    <div class="stat-icon">I</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('inventory.stockQtyPage'))}</p><p class="stat-value">${fmtQty(totalQty)}</p><p class="stat-hint">${esc(t('inventory.sumHint'))}</p></div>
                    <div class="stat-icon green">SUM</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('dash.lowStockAlerts'))}</p><p class="stat-value">${(lowStock || []).length}</p><p class="stat-hint">${esc(t('inventory.lowStockHint'))}</p></div>
                    <div class="stat-icon ${(lowStock || []).length ? 'red' : 'green'}">!</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">${esc(t('inventory.defaultWarehouse'))}</p><p class="stat-value" style="font-size:20px">${DEFAULT_WAREHOUSE}</p><p class="stat-hint">${esc(t('inventory.defaultWarehouseHint'))}</p></div>
                    <div class="stat-icon orange">W</div>
                </div>
            </div>

            <div class="panel">
                <div class="toolbar">
                    <input class="input" id="inventoryKeyword" style="width:240px" placeholder="${esc(t('inventory.searchPlaceholder'))}" value="${esc(state.inventoryKeyword)}">
                    <button type="button" class="btn btn-ghost" id="inventorySearchBtn">${esc(t('common.search'))}</button>
                    <button type="button" class="btn btn-ghost" id="inventoryResetBtn">${esc(t('common.reset'))}</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="newAdjustBtn">${esc(t('inventory.adjustBtn'))}</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>${esc(t('common.item'))}</th><th>${esc(t('inventory.warehouse'))}</th><th class="num">${esc(t('common.quantity'))}</th>
                                <th class="num">${esc(t('inventory.safetyStock'))}</th><th>${esc(t('common.status'))}</th><th>${esc(t('common.updatedAt'))}</th><th>${esc(t('common.actions'))}</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(7, t('inventory.empty'))}</tbody>
                    </table>
                </div>
                ${paginationHtml(data, t('inventory.pageLabel'))}
            </div>
        `);

        const search = () => {
            state.inventoryKeyword = pageContent.querySelector('#inventoryKeyword').value.trim();
            state.inventoryPage = 1;
            renderPage();
        };
        pageContent.querySelector('#inventorySearchBtn').addEventListener('click', search);
        pageContent.querySelector('#inventoryKeyword').addEventListener('keydown', e => {
            if (e.key === 'Enter') search();
        });
        pageContent.querySelector('#inventoryResetBtn').addEventListener('click', () => {
            state.inventoryKeyword = '';
            state.inventoryPage = 1;
            renderPage();
        });
        pageContent.querySelector('#newAdjustBtn').addEventListener('click', () => openAdjustModal(null));
        pageContent.querySelectorAll('[data-adjust-item]').forEach(btn => {
            btn.addEventListener('click', () => openAdjustModal({
                itemId: btn.dataset.adjustItem,
                warehouse: btn.dataset.warehouse,
                current: btn.dataset.current
            }));
        });
        bindPager();
    }

    function openAdjustModal(prefill) {
        const allItems = Array.from(state.itemsMap.values());
        if (!allItems.length) {
            toast(t('inventory.errNeedItem'), 'info');
            return;
        }
        const selectedId = prefill && prefill.itemId ? prefill.itemId : allItems[0].id;
        const content = `
            <div class="form-grid">
                <div class="form-field full">
                    <label>${esc(t('common.item'))} <span class="req">*</span></label>
                    <select class="select" name="itemId" ${prefill && prefill.itemId ? 'disabled' : ''}>
                        ${itemOptions(selectedId, 'costPrice')}
                    </select>
                </div>
                <div class="form-field">
                    <label>${esc(t('inventory.warehouse'))}</label>
                    <input class="input" name="warehouse" value="${esc(prefill && prefill.warehouse ? prefill.warehouse : DEFAULT_WAREHOUSE)}">
                </div>
                <div class="form-field">
                    <label>${esc(t('inventory.targetQty'))} <span class="req">*</span></label>
                    <input class="input" name="targetQty" type="number" min="0" step="0.001" required value="${esc(prefill && prefill.current != null ? prefill.current : 0)}">
                    <span class="form-hint">${esc(t('inventory.targetQtyHint'))}</span>
                </div>
                <div class="form-field full">
                    <label>${esc(t('inventory.reason'))}</label>
                    <input class="input" name="reason" maxlength="100" placeholder="${esc(t('inventory.reasonPlaceholder'))}">
                </div>
            </div>`;

        showModal({
            title: t('inventory.adjustTitle'),
            content,
            confirmText: t('inventory.confirmAdjust'),
            onConfirm: async form => {
                const itemId = prefill && prefill.itemId ? prefill.itemId : form.elements.itemId.value;
                const targetQty = form.elements.targetQty.value;
                if (targetQty === '' || Number(targetQty) < 0) throw new Error(t('inventory.errTargetNegative'));
                const params = {
                    itemId,
                    warehouse: form.elements.warehouse.value.trim() || DEFAULT_WAREHOUSE,
                    targetQty,
                    reason: form.elements.reason.value.trim()
                };
                await api('/api/inventory/adjust' + query(params), { method: 'POST' });
                toast(t('inventory.adjusted'));
                await renderInventory();
            }
        });
    }

    // ---------- Purchases / Sales ----------
    function orderConfig(kind) {
        if (kind === 'purchases') {
            return {
                kind: 'purchases',
                statusKind: 'purchase',
                endpoint: '/api/purchases',
                noField: 'poNo',
                partnerField: 'supplier',
                partnerLabel: t('orders.supplier'),
                noLabel: t('orders.poLabel'),
                noPlaceholder: t('orders.noPlaceholder'),
                actionLabel: t('orders.receive'),
                actionApi: id => `/api/purchases/${id}/receive`,
                actionConfirm: row => t('orders.receiveConfirm', { no: row.poNo }),
                priceField: 'costPrice',
                priceLabel: t('orders.priceLabelPurchase'),
                statusOptions: [
                    ['draft', t('status.draft')],
                    ['confirmed', t('status.confirmed')],
                    ['received', t('status.received')],
                    ['cancelled', t('status.cancelled')]
                ],
                newButton: t('orders.newPurchase'),
                detailTitle: t('orders.detailTitlePurchase'),
                emptyText: t('orders.emptyPurchases'),
                newTitle: t('orders.newPurchaseTitle'),
                createdToast: t('orders.purchaseCreated')
            };
        }
        return {
            kind: 'sales',
            statusKind: 'sales',
            endpoint: '/api/sales',
            noField: 'soNo',
            partnerField: 'customer',
            partnerLabel: t('orders.customer'),
            noLabel: t('orders.soLabel'),
            noPlaceholder: t('orders.noPlaceholder'),
            actionLabel: t('orders.ship'),
            actionApi: id => `/api/sales/${id}/ship`,
            actionConfirm: row => t('orders.shipConfirm', { no: row.soNo }),
            priceField: 'salePrice',
            priceLabel: t('orders.priceLabelSales'),
            statusOptions: [
                ['draft', t('status.draft')],
                ['confirmed', t('status.confirmed')],
                ['shipped', t('status.shipped')],
                ['cancelled', t('status.cancelled')]
            ],
            newButton: t('orders.newSales'),
            detailTitle: t('orders.detailTitleSales'),
            emptyText: t('orders.emptySales'),
            newTitle: t('orders.newSalesTitle'),
            createdToast: t('orders.salesCreated')
        };
    }

    async function renderOrders(kind) {
        const config = orderConfig(kind);
        await refreshItemsCacheQuietly();
        const filters = state.orderFilters[kind];
        const orders = await api(config.endpoint + query({
            status: filters.status,
            keyword: filters.keyword
        }));

        const rows = (orders || []).map(row => {
            const canAct = ['draft', 'confirmed'].includes(row.status);
            return `
                <tr>
                    <td><div class="cell-main">${esc(row[config.noField])}</div><div class="cell-sub">#${row.id}</div></td>
                    <td>${esc(row[config.partnerField])}</td>
                    <td>${statusBadge(config.statusKind, row.status)}</td>
                    <td class="num">${fmtMoney(row.totalAmount)}</td>
                    <td>${fmtDate(row.createdAt)}</td>
                    <td>
                        <div class="actions">
                            <button type="button" class="btn-link" data-detail-order="${row.id}">${esc(t('common.details'))}</button>
                            ${canAct ? `<button type="button" class="btn-link success" data-action-order="${row.id}">${esc(config.actionLabel)}</button>` : ''}
                        </div>
                    </td>
                </tr>`;
        }).join('');

        setContent(`
            <div class="panel">
                <div class="toolbar">
                    <select class="select" id="orderStatusFilter" style="width:140px">
                        <option value="">${esc(t('orders.allStatuses'))}</option>
                        ${config.statusOptions.map(([value, label]) => `<option value="${value}" ${filters.status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}
                    </select>
                    <input class="input" id="orderKeyword" style="width:230px" placeholder="${esc(t('orders.searchPlaceholder', { partner: config.partnerLabel }))}" value="${esc(filters.keyword)}">
                    <button type="button" class="btn btn-ghost" id="orderSearchBtn">${esc(t('common.search'))}</button>
                    <button type="button" class="btn btn-ghost" id="orderResetBtn">${esc(t('common.reset'))}</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="createOrderBtn">${esc(config.newButton)}</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>${esc(config.noLabel)}</th>
                                <th>${esc(config.partnerLabel)}</th>
                                <th>${esc(t('common.status'))}</th>
                                <th class="num">${esc(t('orders.totalAmount'))}</th>
                                <th>${esc(t('common.createdAt'))}</th>
                                <th>${esc(t('common.actions'))}</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(6, config.emptyText)}</tbody>
                    </table>
                </div>
            </div>
        `);

        const applyFilter = () => {
            filters.status = pageContent.querySelector('#orderStatusFilter').value;
            filters.keyword = pageContent.querySelector('#orderKeyword').value.trim();
            renderPage();
        };
        pageContent.querySelector('#orderStatusFilter').addEventListener('change', applyFilter);
        pageContent.querySelector('#orderSearchBtn').addEventListener('click', applyFilter);
        pageContent.querySelector('#orderKeyword').addEventListener('keydown', e => {
            if (e.key === 'Enter') applyFilter();
        });
        pageContent.querySelector('#orderResetBtn').addEventListener('click', () => {
            filters.status = '';
            filters.keyword = '';
            renderPage();
        });
        pageContent.querySelector('#createOrderBtn').addEventListener('click', () => openOrderModal(config));
        pageContent.querySelectorAll('[data-detail-order]').forEach(btn => {
            btn.addEventListener('click', () => openOrderDetail(config, btn.dataset.detailOrder));
        });
        pageContent.querySelectorAll('[data-action-order]').forEach(btn => {
            btn.addEventListener('click', () => {
                const order = (orders || []).find(row => Number(row.id) === Number(btn.dataset.actionOrder));
                if (order) openOrderAction(config, order);
            });
        });
    }

    async function openOrderDetail(config, id) {
        try {
            const data = await api(`${config.endpoint}/${id}`);
            const order = data.order || {};
            const lines = data.items || [];
            const lineRows = lines.map(line => `
                <tr>
                    <td>${esc(itemLabel(line.itemId))}</td>
                    <td class="num">${fmtQty(line.quantity)}</td>
                    <td class="num">${fmtMoney(line.price)}</td>
                    <td class="num">${fmtMoney(Number(line.quantity || 0) * Number(line.price || 0))}</td>
                </tr>`).join('');
            showModal({
                title: config.detailTitle,
                wide: true,
                confirmText: t('common.close'),
                onConfirm: async () => true,
                content: `
                    <div class="detail-grid">
                        <div class="detail-item"><div class="label">${esc(t('orders.orderNo'))}</div><div class="value">${esc(order[config.noField])}</div></div>
                        <div class="detail-item"><div class="label">${esc(config.partnerLabel)}</div><div class="value">${esc(order[config.partnerField])}</div></div>
                        <div class="detail-item"><div class="label">${esc(t('common.status'))}</div><div class="value">${statusBadge(config.statusKind, order.status)}</div></div>
                        <div class="detail-item"><div class="label">${esc(t('orders.totalAmount'))}</div><div class="value">${fmtMoney(order.totalAmount)}</div></div>
                        <div class="detail-item"><div class="label">${esc(t('common.createdAt'))}</div><div class="value">${fmtDate(order.createdAt)}</div></div>
                    </div>
                    <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px;overflow:hidden">
                        <table class="table" style="min-width:520px">
                            <thead><tr><th>${esc(t('common.item'))}</th><th class="num">${esc(t('common.qty'))}</th><th class="num">${esc(config.priceLabel)}</th><th class="num">${esc(t('orders.subtotal'))}</th></tr></thead>
                            <tbody>${lineRows || emptyRow(4, t('orders.noLines'))}</tbody>
                        </table>
                    </div>`
            });
        } catch (err) {
            toast(err.message || t('orders.failedDetails'), 'error');
        }
    }

    function openOrderAction(config, order) {
        showModal({
            title: config.actionLabel,
            content: `<p style="margin:0">${esc(config.actionConfirm(order))}</p>`,
            confirmText: config.actionLabel,
            onConfirm: async () => {
                await api(config.actionApi(order.id), { method: 'POST' });
                toast(t('orders.actionSucceeded', { action: config.actionLabel }));
                await renderPage();
            }
        });
    }

    function lineRowHtml(config) {
        return `
            <div class="line-row" data-line>
                <select class="select" data-field="itemId" required>${itemOptions(null, config.priceField)}</select>
                <input class="input" type="number" data-field="quantity" min="0.001" step="0.001" placeholder="${esc(t('common.qty'))}" value="1" required>
                <input class="input" type="number" data-field="price" min="0" step="0.01" placeholder="${esc(config.priceLabel)}" value="0" required>
                <div class="line-total">$0.00</div>
                <button type="button" class="btn btn-danger btn-sm" data-remove-line>${esc(t('common.remove'))}</button>
            </div>`;
    }

    function bindLineEditor(modal, config) {
        const list = modal.querySelector('#lineList');
        const totalEl = modal.querySelector('#lineTotalText');

        const recalc = () => {
            let total = 0;
            modal.querySelectorAll('[data-line]').forEach(row => {
                const qty = Number(row.querySelector('[data-field="quantity"]').value || 0);
                const price = Number(row.querySelector('[data-field="price"]').value || 0);
                const lineTotal = qty * price;
                total += lineTotal;
                row.querySelector('.line-total').textContent = fmtMoney(lineTotal);
            });
            totalEl.textContent = fmtMoney(total);
        };

        modal.addEventListener('input', e => {
            if (e.target.matches('[data-field="quantity"], [data-field="price"]')) recalc();
        });
        modal.addEventListener('change', e => {
            if (e.target.matches('[data-field="itemId"]')) {
                const row = e.target.closest('[data-line]');
                const selected = e.target.selectedOptions[0];
                const priceInput = row.querySelector('[data-field="price"]');
                if (selected && priceInput && Number(priceInput.value || 0) === 0) {
                    priceInput.value = selected.dataset.price || 0;
                }
                recalc();
            }
        });
        modal.querySelector('#addLineBtn').addEventListener('click', () => {
            list.insertAdjacentHTML('beforeend', lineRowHtml(config));
            recalc();
        });
        modal.addEventListener('click', e => {
            if (e.target.matches('[data-remove-line]')) {
                if (modal.querySelectorAll('[data-line]').length <= 1) {
                    toast(t('orders.errAtLeastOneLine'), 'info');
                    return;
                }
                e.target.closest('[data-line]').remove();
                recalc();
            }
        });
        recalc();
    }

    function openOrderModal(config) {
        const allItems = Array.from(state.itemsMap.values());
        if (!allItems.length) {
            toast(t('inventory.errNeedItem'), 'info');
            return;
        }
        const content = `
            <div class="form-grid">
                <div class="form-field">
                    <label>${esc(config.noLabel)}</label>
                    <input class="input" name="${config.noField}" maxlength="64" placeholder="${esc(config.noPlaceholder)}">
                </div>
                <div class="form-field">
                    <label>${esc(config.partnerLabel)} <span class="req">*</span></label>
                    <input class="input" name="${config.partnerField}" maxlength="128" required placeholder="${esc(t('orders.errPartner', { partner: config.partnerLabel }))}">
                </div>
                <div class="form-field full">
                    <label>${esc(t('orders.orderLines'))} <span class="req">*</span></label>
                    <div class="line-head">
                        <span>${esc(t('common.item'))}</span><span>${esc(t('common.qty'))}</span><span>${esc(config.priceLabel)}</span><span style="text-align:right">${esc(t('orders.subtotal'))}</span><span></span>
                    </div>
                    <div class="line-editor" id="lineList">${lineRowHtml(config)}</div>
                    <button type="button" class="btn btn-ghost btn-sm" id="addLineBtn" style="margin-top:10px;align-self:flex-start">${esc(t('orders.addLine'))}</button>
                    <div class="line-total-bar"><span>${esc(t('orders.orderTotal'))}</span><span id="lineTotalText">$0.00</span></div>
                </div>
            </div>`;

        showModal({
            title: config.newTitle,
            wide: true,
            content,
            confirmText: t('orders.createOrder'),
            onMount: modal => bindLineEditor(modal, config),
            onConfirm: async form => {
                const partner = form.elements[config.partnerField].value.trim();
                if (!partner) throw new Error(t('orders.errPartner', { partner: config.partnerLabel }));
                const rows = Array.from(form.querySelectorAll('[data-line]'));
                const items = rows.map(row => ({
                    itemId: Number(row.querySelector('[data-field="itemId"]').value),
                    quantity: Number(row.querySelector('[data-field="quantity"]').value),
                    price: Number(row.querySelector('[data-field="price"]').value)
                }));
                if (!items.length) throw new Error(t('orders.errAtLeastOneLine'));
                for (const line of items) {
                    if (!line.itemId) throw new Error(t('orders.errSelectItem'));
                    if (!(line.quantity > 0)) throw new Error(t('orders.errQtyPositive'));
                    if (!(line.price >= 0)) throw new Error(t('orders.errPriceNegative'));
                }
                const payload = {
                    [config.noField]: form.elements[config.noField].value.trim() || null,
                    [config.partnerField]: partner,
                    items
                };
                await api(config.endpoint, { method: 'POST', body: payload });
                toast(config.createdToast);
                await renderPage();
            }
        });
    }

    // ---------- Pagination / navigation / refresh ----------
    function bindPager() {
        pageContent.querySelectorAll('[data-pager]').forEach(btn => {
            btn.addEventListener('click', () => {
                const delta = btn.dataset.pager === 'next' ? 1 : -1;
                if (state.page === 'items') state.itemPage = Math.max(1, state.itemPage + delta);
                if (state.page === 'inventory') state.inventoryPage = Math.max(1, state.inventoryPage + delta);
                renderPage();
            });
        });
    }

    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => navigate(btn.dataset.page));
    });

    const langBtn = document.getElementById('langBtn');
    if (langBtn) {
        langBtn.addEventListener('click', async () => {
            state.lang = state.lang === 'zh' ? 'en' : 'zh';
            try {
                localStorage.setItem(LANG_STORAGE_KEY, state.lang);
            } catch (e) {
                // Ignore storage failures
            }
            modalRoot.classList.add('hidden');
            modalRoot.innerHTML = '';
            applyStaticText();
            setHeader(state.page);
            await renderPage();
        });
    }

    document.getElementById('refreshBtn').addEventListener('click', async () => {
        await renderPage();
        toast(t('orders.refreshDone'), 'info');
    });

    // Start
    applyStaticText();
    navigate('dashboard');
})();
