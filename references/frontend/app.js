(() => {
    'use strict';

    const PAGE_META = {
        dashboard: { title: '业务概览', subtitle: '查看库存健康度与近期单据动态' },
        items: { title: '物料管理', subtitle: '维护物料主数据、SKU 与价格信息' },
        inventory: { title: '库存管理', subtitle: '实时库存、盘点调整与低库存预警' },
        purchases: { title: '采购管理', subtitle: '创建采购单并收货入库' },
        sales: { title: '销售管理', subtitle: '创建销售单并校验库存后出库' }
    };

    const state = {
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

    // ---------- 基础工具 ----------
    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function fmtMoney(value) {
        return '¥' + Number(value || 0).toLocaleString('zh-CN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function fmtQty(value) {
        return Number(value || 0).toLocaleString('zh-CN', {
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
            const message = (data && typeof data === 'object' && data.message)
                || (typeof data === 'string' && data)
                || `请求失败（HTTP ${res.status}）`;
            throw new Error(message);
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
        return item ? `${item.name}（${item.sku}）` : `物料 #${itemId}`;
    }

    function itemOptions(selectedId, priceField) {
        const options = Array.from(state.itemsMap.values())
            .sort((a, b) => Number(a.id) - Number(b.id))
            .map(item => {
                const selected = Number(item.id) === Number(selectedId) ? 'selected' : '';
                const price = item[priceField] == null ? 0 : item[priceField];
                return `<option value="${item.id}" data-price="${esc(price)}" ${selected}>${esc(item.name)}（${esc(item.sku)}）</option>`;
            });
        return options.join('');
    }

    function setHeader(key) {
        document.getElementById('pageTitle').textContent = PAGE_META[key].title;
        document.getElementById('pageSubtitle').textContent = PAGE_META[key].subtitle;
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.page === key);
        });
    }

    function setContent(html) {
        pageContent.innerHTML = html;
    }

    function emptyRow(colspan, text = '暂无数据') {
        return `<tr><td colspan="${colspan}"><div class="empty-state"><div class="empty-icon">◌</div>${esc(text)}</div></td></tr>`;
    }

    function statusBadge(kind, status) {
        const maps = {
            purchase: {
                draft: ['草稿', 'info'],
                confirmed: ['已确认', 'warning'],
                received: ['已入库', 'success'],
                cancelled: ['已取消', 'danger']
            },
            sales: {
                draft: ['草稿', 'info'],
                confirmed: ['已确认', 'warning'],
                shipped: ['已出库', 'success'],
                cancelled: ['已取消', 'danger']
            }
        };
        const def = (maps[kind] && maps[kind][status]) || [status || '未知', ''];
        return `<span class="badge ${def[1]}">${esc(def[0])}</span>`;
    }

    function paginationHtml(data, label) {
        const current = Number(data && data.current) || 1;
        const pages = Math.max(1, Number(data && data.pages) || 1);
        const total = Number(data && data.total) || 0;
        return `
            <div class="pagination">
                <span>${esc(label)}共 ${total} 条 · 第 ${current} / ${pages} 页</span>
                <div class="pager">
                    <button type="button" class="btn btn-ghost btn-sm" data-pager="prev" ${current <= 1 ? 'disabled' : ''}>上一页</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-pager="next" ${current >= pages ? 'disabled' : ''}>下一页</button>
                </div>
            </div>`;
    }

    // ---------- 弹窗 ----------
    function showModal(options) {
        const {
            title, content, confirmText = '确定', cancelText = '取消',
            wide = false, danger = false, onConfirm = null, onMount = null
        } = options;
        modalRoot.innerHTML = `
            <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
                <div class="modal-header">
                    <h3>${esc(title)}</h3>
                    <button type="button" class="modal-close" data-modal-close aria-label="关闭">&times;</button>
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
                toast(err.message || '操作失败', 'error');
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });

        if (typeof onMount === 'function') {
            onMount(modalRoot.querySelector('.modal'), close);
        }
        return { modal: modalRoot.querySelector('.modal'), close };
    }

    // ---------- 路由 ----------
    async function navigate(page) {
        if (!PAGE_META[page]) return;
        state.page = page;
        setHeader(page);
        await renderPage();
    }

    async function renderPage() {
        setContent('<div class="loading-box">正在加载数据...</div>');
        try {
            if (state.page === 'dashboard') await renderDashboard();
            else if (state.page === 'items') await renderItems();
            else if (state.page === 'inventory') await renderInventory();
            else if (state.page === 'purchases') await renderOrders('purchases');
            else if (state.page === 'sales') await renderOrders('sales');
        } catch (err) {
            setContent(`<div class="panel"><div class="empty-state"><div class="empty-icon">!</div>${esc(err.message || '加载失败')}</div></div>`);
            toast(err.message || '加载失败', 'error');
        }
    }

    // ---------- 业务概览 ----------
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
                        <div class="alert-title">${esc(item ? item.name : '物料 #' + row.itemId)}</div>
                        <div class="alert-desc">${esc(item ? item.sku : '')} · ${esc(row.warehouse || '默认仓')}</div>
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
                    <div><p class="stat-label">物料总数</p><p class="stat-value">${items.length}</p><p class="stat-hint">已维护 SKU 主数据</p></div>
                    <div class="stat-icon">▦</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">库存总量</p><p class="stat-value">${fmtQty(totalQty)}</p><p class="stat-hint">${invRecords.length} 条库存记录</p></div>
                    <div class="stat-icon green">◫</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">低库存预警</p><p class="stat-value">${(lowStock || []).length}</p><p class="stat-hint">低于安全库存需关注</p></div>
                    <div class="stat-icon ${(lowStock || []).length > 0 ? 'red' : 'green'}">!</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">待处理单据</p><p class="stat-value">${pendingCount}</p><p class="stat-hint">采购 ${pendingPurchases.length} · 销售 ${pendingSales.length}</p></div>
                    <div class="stat-icon orange">↕</div>
                </div>
            </div>

            <div class="dashboard-grid">
                <div class="panel">
                    <div class="panel-header">
                        <h3>低库存预警 <span class="muted">quantity &lt; safety_stock</span></h3>
                        <button type="button" class="btn btn-ghost btn-sm" id="goInventory">查看库存</button>
                    </div>
                    ${(lowStock || []).length ? `<div class="alert-list">${lowStockRows}</div>` : '<div class="empty-state"><div class="empty-icon">✓</div>当前没有低库存预警</div>'}
                </div>
                <div class="panel">
                    <div class="panel-header"><h3>快捷入口</h3></div>
                    <div class="panel-body" style="display:flex;flex-direction:column;gap:10px">
                        <button type="button" class="btn btn-primary" data-go="items">＋ 新增 / 管理物料</button>
                        <button type="button" class="btn btn-ghost" data-go="inventory">调整库存 / 盘点</button>
                        <button type="button" class="btn btn-ghost" data-go="purchases">创建采购单并收货</button>
                        <button type="button" class="btn btn-ghost" data-go="sales">创建销售单并出库</button>
                    </div>
                </div>
            </div>

            <div class="dashboard-grid">
                <div class="panel">
                    <div class="panel-header">
                        <h3>最近采购单</h3>
                        <button type="button" class="btn btn-ghost btn-sm" data-go="purchases">全部采购</button>
                    </div>
                    <div class="table-wrap">
                        <table class="table" style="min-width:420px">
                            <thead><tr><th>单号 / 供应商</th><th>状态</th><th class="num">金额</th></tr></thead>
                            <tbody>${recentPurchases || emptyRow(3, '暂无采购单')}</tbody>
                        </table>
                    </div>
                </div>
                <div class="panel">
                    <div class="panel-header">
                        <h3>最近销售单</h3>
                        <button type="button" class="btn btn-ghost btn-sm" data-go="sales">全部销售</button>
                    </div>
                    <div class="table-wrap">
                        <table class="table" style="min-width:420px">
                            <thead><tr><th>单号 / 客户</th><th>状态</th><th class="num">金额</th></tr></thead>
                            <tbody>${recentSales || emptyRow(3, '暂无销售单')}</tbody>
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

    // ---------- 物料管理 ----------
    async function renderItems() {
        const data = await api('/api/items' + query({
            page: state.itemPage,
            size: 10,
            keyword: state.itemKeyword
        }));
        const records = data.records || [];
        state.itemsMap = new Map();
        await refreshItemsCacheQuietly();

        const rows = records.map(item => `
            <tr>
                <td><div class="cell-main">${esc(item.sku)}</div><div class="cell-sub">#${item.id}</div></td>
                <td><div class="cell-main">${esc(item.name)}</div><div class="cell-sub">${esc(item.category || '未分类')}</div></td>
                <td>${esc(item.unit || '个')}</td>
                <td class="num">${fmtMoney(item.costPrice)}</td>
                <td class="num">${fmtMoney(item.salePrice)}</td>
                <td>${fmtDate(item.createdAt)}</td>
                <td>
                    <div class="actions">
                        <button type="button" class="btn-link" data-edit-item="${item.id}">编辑</button>
                        <button type="button" class="btn-link danger" data-delete-item="${item.id}">删除</button>
                    </div>
                </td>
            </tr>`).join('');

        setContent(`
            <div class="panel">
                <div class="toolbar">
                    <input class="input" id="itemKeyword" style="width:240px" placeholder="搜索名称 / SKU" value="${esc(state.itemKeyword)}">
                    <button type="button" class="btn btn-ghost" id="itemSearchBtn">查询</button>
                    <button type="button" class="btn btn-ghost" id="itemResetBtn">重置</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="addItemBtn">＋ 新增物料</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>SKU</th><th>物料名称 / 分类</th><th>单位</th>
                                <th class="num">成本价</th><th class="num">销售价</th><th>创建时间</th><th>操作</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(7, '还没有物料，点击右上角新增')}</tbody>
                    </table>
                </div>
                ${paginationHtml(data, '物料')}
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
            // 缓存失败不阻塞当前页面展示
        }
    }

    function openItemModal(item) {
        const isEdit = !!item;
        const content = `
            <div class="form-grid">
                <div class="form-field">
                    <label>物料 SKU <span class="req">*</span></label>
                    <input class="input" name="sku" maxlength="64" required value="${esc(item ? item.sku : '')}" placeholder="如 SKU-002">
                </div>
                <div class="form-field">
                    <label>物料名称 <span class="req">*</span></label>
                    <input class="input" name="name" maxlength="128" required value="${esc(item ? item.name : '')}" placeholder="如 测试物料A">
                </div>
                <div class="form-field">
                    <label>分类</label>
                    <input class="input" name="category" maxlength="64" value="${esc(item ? item.category || '' : '')}" placeholder="如 默认分类">
                </div>
                <div class="form-field">
                    <label>单位</label>
                    <input class="input" name="unit" maxlength="16" value="${esc(item ? item.unit || '个' : '个')}" placeholder="个 / 箱 / kg">
                </div>
                <div class="form-field">
                    <label>成本价</label>
                    <input class="input" name="costPrice" type="number" min="0" step="0.01" value="${item && item.costPrice != null ? esc(item.costPrice) : '0'}">
                </div>
                <div class="form-field">
                    <label>销售价</label>
                    <input class="input" name="salePrice" type="number" min="0" step="0.01" value="${item && item.salePrice != null ? esc(item.salePrice) : '0'}">
                </div>
            </div>`;

        showModal({
            title: isEdit ? '编辑物料' : '新增物料',
            content,
            confirmText: isEdit ? '保存修改' : '创建物料',
            onConfirm: async form => {
                const payload = {
                    sku: form.elements.sku.value.trim(),
                    name: form.elements.name.value.trim(),
                    category: form.elements.category.value.trim() || null,
                    unit: form.elements.unit.value.trim() || '个',
                    costPrice: form.elements.costPrice.value === '' ? 0 : Number(form.elements.costPrice.value),
                    salePrice: form.elements.salePrice.value === '' ? 0 : Number(form.elements.salePrice.value)
                };
                if (!payload.sku) throw new Error('请填写物料 SKU');
                if (!payload.name) throw new Error('请填写物料名称');
                if (payload.costPrice < 0 || payload.salePrice < 0) throw new Error('价格不能为负数');
                if (isEdit) {
                    await api(`/api/items/${item.id}`, { method: 'PUT', body: payload });
                    toast('物料已更新');
                } else {
                    await api('/api/items', { method: 'POST', body: payload });
                    toast('物料已创建');
                }
                await renderItems();
            }
        });
    }

    function confirmDeleteItem(item) {
        showModal({
            title: '删除物料',
            content: `<p style="margin:0">确定删除物料 <strong>${esc(item.name)}</strong>（${esc(item.sku)}）吗？</p><p class="form-hint" style="margin:10px 0 0">已被库存、采购明细或销售明细引用的物料不可删除。</p>`,
            confirmText: '确认删除',
            danger: true,
            onConfirm: async () => {
                await api(`/api/items/${item.id}`, { method: 'DELETE' });
                toast('物料已删除');
                await renderItems();
            }
        });
    }

    // ---------- 库存管理 ----------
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
                        <div class="cell-main">${esc(item ? item.name : '物料 #' + row.itemId)}</div>
                        <div class="cell-sub">${esc(item ? item.sku : '')} · itemId=${row.itemId}</div>
                    </td>
                    <td>${esc(row.warehouse || '默认仓')}</td>
                    <td class="num"><strong>${fmtQty(row.quantity)}</strong></td>
                    <td class="num">${fmtQty(row.safetyStock)}</td>
                    <td>${isLow ? '<span class="badge danger">低库存</span>' : '<span class="badge success">充足</span>'}</td>
                    <td>${fmtDate(row.updatedAt)}</td>
                    <td>
                        <div class="actions">
                            <button type="button" class="btn-link" data-adjust-item="${row.itemId}" data-warehouse="${esc(row.warehouse || '默认仓')}" data-current="${esc(row.quantity)}">调整库存</button>
                        </div>
                    </td>
                </tr>`;
        }).join('');

        setContent(`
            <div class="stats-grid">
                <div class="stat-card">
                    <div><p class="stat-label">当前页库存记录</p><p class="stat-value">${records.length}</p><p class="stat-hint">库存总数 ${Number(data.total || 0)} 条</p></div>
                    <div class="stat-icon">◫</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">当前页库存总量</p><p class="stat-value">${fmtQty(totalQty)}</p><p class="stat-hint">按当前筛选结果汇总</p></div>
                    <div class="stat-icon green">Σ</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">低库存预警</p><p class="stat-value">${(lowStock || []).length}</p><p class="stat-hint">需及时补货或调整安全库存</p></div>
                    <div class="stat-icon ${(lowStock || []).length ? 'red' : 'green'}">!</div>
                </div>
                <div class="stat-card">
                    <div><p class="stat-label">默认仓库</p><p class="stat-value" style="font-size:20px">默认仓</p><p class="stat-hint">MVP 按 物料 + 仓库 定位</p></div>
                    <div class="stat-icon orange">⌂</div>
                </div>
            </div>

            <div class="panel">
                <div class="toolbar">
                    <input class="input" id="inventoryKeyword" style="width:240px" placeholder="按物料名称 / SKU 搜索" value="${esc(state.inventoryKeyword)}">
                    <button type="button" class="btn btn-ghost" id="inventorySearchBtn">查询</button>
                    <button type="button" class="btn btn-ghost" id="inventoryResetBtn">重置</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="newAdjustBtn">＋ 库存调整</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>物料</th><th>仓库</th><th class="num">当前库存</th>
                                <th class="num">安全库存</th><th>状态</th><th>更新时间</th><th>操作</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(7, '暂无库存记录，请先采购收货或手动调整库存')}</tbody>
                    </table>
                </div>
                ${paginationHtml(data, '库存')}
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
            toast('请先创建物料', 'info');
            return;
        }
        const selectedId = prefill && prefill.itemId ? prefill.itemId : allItems[0].id;
        const content = `
            <div class="form-grid">
                <div class="form-field full">
                    <label>物料 <span class="req">*</span></label>
                    <select class="select" name="itemId" ${prefill && prefill.itemId ? 'disabled' : ''}>
                        ${itemOptions(selectedId, 'costPrice')}
                    </select>
                </div>
                <div class="form-field">
                    <label>仓库</label>
                    <input class="input" name="warehouse" value="${esc(prefill && prefill.warehouse ? prefill.warehouse : '默认仓')}">
                </div>
                <div class="form-field">
                    <label>目标库存 <span class="req">*</span></label>
                    <input class="input" name="targetQty" type="number" min="0" step="0.001" required value="${esc(prefill && prefill.current != null ? prefill.current : 0)}">
                    <span class="form-hint">调整后库存 = 目标库存，系统自动写入 adjust 流水</span>
                </div>
                <div class="form-field full">
                    <label>调整原因</label>
                    <input class="input" name="reason" maxlength="100" placeholder="如 盘盈 / 盘亏 / 报损（可选）">
                </div>
            </div>`;

        showModal({
            title: '库存调整',
            content,
            confirmText: '确认调整',
            onConfirm: async form => {
                const itemId = prefill && prefill.itemId ? prefill.itemId : form.elements.itemId.value;
                const targetQty = form.elements.targetQty.value;
                if (targetQty === '' || Number(targetQty) < 0) throw new Error('目标库存必须为非负数');
                const params = {
                    itemId,
                    warehouse: form.elements.warehouse.value.trim() || '默认仓',
                    targetQty,
                    reason: form.elements.reason.value.trim()
                };
                await api('/api/inventory/adjust' + query(params), { method: 'POST' });
                toast('库存调整成功');
                await renderInventory();
            }
        });
    }

    // ---------- 采购 / 销售 ----------
    function orderConfig(kind) {
        if (kind === 'purchases') {
            return {
                kind: 'purchases',
                statusKind: 'purchase',
                endpoint: '/api/purchases',
                noField: 'poNo',
                partnerField: 'supplier',
                partnerLabel: '供应商',
                noLabel: '采购单号',
                noPlaceholder: '留空自动生成',
                actionLabel: '收货入库',
                actionApi: id => `/api/purchases/${id}/receive`,
                actionConfirm: row => `确认对采购单 ${row.poNo} 执行收货入库？收货后对应物料库存将增加。`,
                priceField: 'costPrice',
                priceLabel: '采购单价',
                statusOptions: [['draft', '草稿'], ['confirmed', '已确认'], ['received', '已入库'], ['cancelled', '已取消']]
            };
        }
        return {
            kind: 'sales',
            statusKind: 'sales',
            endpoint: '/api/sales',
            noField: 'soNo',
            partnerField: 'customer',
            partnerLabel: '客户',
            noLabel: '销售单号',
            noPlaceholder: '留空自动生成',
            actionLabel: '销售出库',
            actionApi: id => `/api/sales/${id}/ship`,
            actionConfirm: row => `确认对销售单 ${row.soNo} 执行出库？出库前会校验库存，库存不足将失败。`,
            priceField: 'salePrice',
            priceLabel: '销售单价',
            statusOptions: [['draft', '草稿'], ['confirmed', '已确认'], ['shipped', '已出库'], ['cancelled', '已取消']]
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
        window.__erpOrderCache = window.__erpOrderCache || {};
        window.__erpOrderCache[kind] = orders || [];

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
                            <button type="button" class="btn-link" data-detail-order="${row.id}">详情</button>
                            ${canAct ? `<button type="button" class="btn-link success" data-action-order="${row.id}">${esc(config.actionLabel)}</button>` : ''}
                        </div>
                    </td>
                </tr>`;
        }).join('');

        setContent(`
            <div class="panel">
                <div class="toolbar">
                    <select class="select" id="orderStatusFilter" style="width:140px">
                        <option value="">全部状态</option>
                        ${config.statusOptions.map(([value, label]) => `<option value="${value}" ${filters.status === value ? 'selected' : ''}>${label}</option>`).join('')}
                    </select>
                    <input class="input" id="orderKeyword" style="width:230px" placeholder="搜索单号 / ${esc(config.partnerLabel)}" value="${esc(filters.keyword)}">
                    <button type="button" class="btn btn-ghost" id="orderSearchBtn">查询</button>
                    <button type="button" class="btn btn-ghost" id="orderResetBtn">重置</button>
                    <div class="spacer"></div>
                    <button type="button" class="btn btn-primary" id="createOrderBtn">＋ 新建${kind === 'purchases' ? '采购单' : '销售单'}</button>
                </div>
                <div class="table-wrap">
                    <table class="table">
                        <thead>
                            <tr>
                                <th>${esc(config.noLabel)}</th>
                                <th>${esc(config.partnerLabel)}</th>
                                <th>状态</th>
                                <th class="num">总金额</th>
                                <th>创建时间</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>${rows || emptyRow(6, `暂无${kind === 'purchases' ? '采购' : '销售'}单据`)}</tbody>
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
                title: `${config.kind === 'purchases' ? '采购单' : '销售单'}详情`,
                wide: true,
                confirmText: '关闭',
                onConfirm: async () => true,
                content: `
                    <div class="detail-grid">
                        <div class="detail-item"><div class="label">单号</div><div class="value">${esc(order[config.noField])}</div></div>
                        <div class="detail-item"><div class="label">${esc(config.partnerLabel)}</div><div class="value">${esc(order[config.partnerField])}</div></div>
                        <div class="detail-item"><div class="label">状态</div><div class="value">${statusBadge(config.statusKind, order.status)}</div></div>
                        <div class="detail-item"><div class="label">总金额</div><div class="value">${fmtMoney(order.totalAmount)}</div></div>
                        <div class="detail-item"><div class="label">创建时间</div><div class="value">${fmtDate(order.createdAt)}</div></div>
                    </div>
                    <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px;overflow:hidden">
                        <table class="table" style="min-width:520px">
                            <thead><tr><th>物料</th><th class="num">数量</th><th class="num">${esc(config.priceLabel)}</th><th class="num">小计</th></tr></thead>
                            <tbody>${lineRows || emptyRow(4, '无明细')}</tbody>
                        </table>
                    </div>`
            });
        } catch (err) {
            toast(err.message || '加载详情失败', 'error');
        }
    }

    function openOrderAction(config, order) {
        showModal({
            title: config.actionLabel,
            content: `<p style="margin:0">${esc(config.actionConfirm(order))}</p>`,
            confirmText: config.actionLabel,
            onConfirm: async () => {
                await api(config.actionApi(order.id), { method: 'POST' });
                toast(`${config.actionLabel}成功`);
                await renderPage();
            }
        });
    }

    function lineRowHtml(config, index) {
        return `
            <div class="line-row" data-line>
                <select class="select" data-field="itemId" required>${itemOptions(null, config.priceField)}</select>
                <input class="input" type="number" data-field="quantity" min="0.001" step="0.001" placeholder="数量" value="1" required>
                <input class="input" type="number" data-field="price" min="0" step="0.01" placeholder="${esc(config.priceLabel)}" value="0" required>
                <div class="line-total">¥0.00</div>
                <button type="button" class="btn btn-danger btn-sm" data-remove-line>删除</button>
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
                    toast('至少保留一行明细', 'info');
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
            toast('请先创建物料，再创建单据', 'info');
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
                    <input class="input" name="${config.partnerField}" maxlength="128" required placeholder="请输入${esc(config.partnerLabel)}名称">
                </div>
                <div class="form-field full">
                    <label>单据明细 <span class="req">*</span></label>
                    <div class="line-head">
                        <span>物料</span><span>数量</span><span>${esc(config.priceLabel)}</span><span style="text-align:right">小计</span><span></span>
                    </div>
                    <div class="line-editor" id="lineList">${lineRowHtml(config)}</div>
                    <button type="button" class="btn btn-ghost btn-sm" id="addLineBtn" style="margin-top:10px;align-self:flex-start">＋ 添加明细行</button>
                    <div class="line-total-bar"><span>单据总金额</span><span id="lineTotalText">¥0.00</span></div>
                </div>
            </div>`;

        showModal({
            title: config.kind === 'purchases' ? '新建采购单' : '新建销售单',
            wide: true,
            content,
            confirmText: '创建单据',
            onMount: modal => bindLineEditor(modal, config),
            onConfirm: async form => {
                const partner = form.elements[config.partnerField].value.trim();
                if (!partner) throw new Error(`请填写${config.partnerLabel}`);
                const rows = Array.from(form.querySelectorAll('[data-line]'));
                const items = rows.map(row => ({
                    itemId: Number(row.querySelector('[data-field="itemId"]').value),
                    quantity: Number(row.querySelector('[data-field="quantity"]').value),
                    price: Number(row.querySelector('[data-field="price"]').value)
                }));
                if (!items.length) throw new Error('请至少添加一行明细');
                for (const line of items) {
                    if (!line.itemId) throw new Error('请选择明细物料');
                    if (!(line.quantity > 0)) throw new Error('明细数量必须大于 0');
                    if (!(line.price >= 0)) throw new Error('单价不能为负数');
                }
                const payload = {
                    [config.noField]: form.elements[config.noField].value.trim() || null,
                    [config.partnerField]: partner,
                    items
                };
                await api(config.endpoint, { method: 'POST', body: payload });
                toast(config.kind === 'purchases' ? '采购单已创建' : '销售单已创建');
                await renderPage();
            }
        });
    }

    // ---------- 分页 / 导航 / 刷新 ----------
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
    document.getElementById('refreshBtn').addEventListener('click', async () => {
        await renderPage();
        toast('数据已刷新', 'info');
    });

    // 启动
    navigate('dashboard');
})();
