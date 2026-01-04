// State
const DEFAULT_STATE = {
    groups: [
        {
            id: 'g-us',
            type: 'us_stock',
            name: '美股 (US Stock)',
            currency: 'USD',
            items: [
                { id: 1, name: 'Apple', ticker: 'AAPL', quantity: 10, price: 0, value: 0, error: '' }
            ]
        },
        {
            id: 'g-tw',
            type: 'tw_stock',
            name: '台股 (TW Stock)',
            currency: 'TWD',
            items: [
                { id: 2, name: '台積電', ticker: '2330', quantity: 1000, price: 0, value: 0, error: '' }
            ]
        },
        {
            id: 'g-bond',
            type: 'bond',
            name: '債券 (Bond)',
            currency: 'USD',
            items: []
        },
        {
            id: 'g-re',
            type: 'real_estate',
            name: '不動產 (Real Estate)',
            currency: 'TWD',
            items: []
        },
        {
            id: 'g-other',
            type: 'cash',
            name: '現金與其他 (Cash & Others)',
            currency: 'TWD',
            items: [
                { id: 3, name: '現金存款', ticker: '', quantity: 1, price: 1000000, value: 1000000, error: '' }
            ]
        }
    ],
    liabilities: [
        { id: 1, name: '房屋貸款 (Mortgage)', value: 5000000 }
    ],
    annualExpense: 600000,
    usdRate: 32.0 // Default fallback
};

let state = JSON.parse(JSON.stringify(DEFAULT_STATE));

const CHART_COLORS = [
    'hsl(220, 90%, 64%)', 'hsl(150, 80%, 45%)', 'hsl(280, 80%, 60%)',
    'hsl(35, 90%, 60%)', 'hsl(190, 80%, 60%)', 'hsl(340, 80%, 60%)'
];

let assetsChart = null;

// DOM Elements
const assetsContainer = document.getElementById('assets-container');
const liabilitiesContainer = document.getElementById('liabilities-container');
const annualExpenseInput = document.getElementById('annual-expense');
const elNetWorth = document.getElementById('val-net-worth');
const elFireTarget = document.getElementById('val-fire-target');
const elProgress = document.getElementById('val-progress');
const elProgressFill = document.getElementById('progress-fill');

// Initialization
async function init() {
    loadState();
    await fetchExchangeRate();
    renderInputs();

    // Initial price fetch for all stock/bond items
    for (const group of state.groups) {
        if (['us_stock', 'tw_stock', 'bond'].includes(group.type)) {
            for (const item of group.items) {
                if (item.ticker && item.price === 0) {
                    fetchPrice(group.id, item.id);
                }
            }
        }
    }

    updateCalculations();

    document.getElementById('btn-add-asset').addEventListener('click', () => addGroup());
    document.getElementById('btn-add-liability').addEventListener('click', () => addLiability());
    document.getElementById('btn-reset').addEventListener('click', () => resetData());

    setupNumberInput(annualExpenseInput, (val) => {
        state.annualExpense = val;
        updateCalculations();
    });

    formatInputDisplay(annualExpenseInput);
}

// Persistence
function saveState() {
    localStorage.setItem('fire_calc_v2_data', JSON.stringify(state));
}

function loadState() {
    const saved = localStorage.getItem('fire_calc_v2_data');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            // Basic migration if coming from flat structure
            if (parsed.groups) state = parsed;
        } catch (e) { console.error(e); }
    }
}

function resetData() {
    if (confirm('確定要重置所有數據嗎？')) {
        state = JSON.parse(JSON.stringify(DEFAULT_STATE));
        saveState();
        location.reload();
    }
}

// API Calls
async function fetchExchangeRate() {
    try {
        const res = await fetch('http://localhost:5000/api/rate');
        const data = await res.json();
        if (data.rate) {
            state.usdRate = data.rate;
            console.log("USD Rate updated:", state.usdRate);
        }
    } catch (e) {
        console.warn("Backend not running, using default rate.");
    }
}

async function fetchPrice(groupId, itemId) {
    const group = state.groups.find(g => g.id === groupId);
    const item = group?.items.find(i => i.id === itemId);
    if (!item || !item.ticker) return;

    item.error = 'Loading...';
    renderInputs();

    try {
        const res = await fetch('http://localhost:5000/api/price', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticker: item.ticker, type: group.type })
        });
        const data = await res.json();

        if (data.price) {
            item.price = data.price;
            item.error = '';
            // Update name matches ticker if it's generic
            if (!item.name || item.name === '新項目') item.name = data.ticker;
        } else {
            item.error = `無法取得代號 [${item.ticker}] 的價格`;
        }
    } catch (e) {
        item.error = `後端連線失敗`;
    }

    updateItemValue(groupId, itemId);
    renderInputs();
    updateCalculations();
}

// Actions
function addGroup() {
    const id = 'g-' + Date.now();
    state.groups.push({
        id,
        type: 'other',
        name: '新類別',
        currency: 'TWD',
        items: []
    });
    renderInputs();
    saveState();
}

function removeGroup(id) {
    state.groups = state.groups.filter(g => g.id !== id);
    renderInputs();
    updateCalculations();
}

function addItem(groupId) {
    const group = state.groups.find(g => g.id === groupId);
    group.items.push({
        id: Date.now(),
        name: '新項目',
        ticker: '',
        quantity: 1,
        price: 0,
        value: 0,
        error: ''
    });
    renderInputs();
    saveState();
}

function removeItem(groupId, itemId) {
    const group = state.groups.find(g => g.id === groupId);
    group.items = group.items.filter(i => i.id !== itemId);
    renderInputs();
    updateCalculations();
}

function updateItemField(groupId, itemId, field, value) {
    const group = state.groups.find(g => g.id === groupId);
    const item = group.items.find(i => i.id === itemId);

    if (field === 'quantity' || field === 'price') {
        item[field] = parseFloat(value.toString().replace(/,/g, '')) || 0;
        updateItemValue(groupId, itemId);
    } else {
        item[field] = value;
    }
    updateCalculations();
}

function updateItemValue(groupId, itemId) {
    const group = state.groups.find(g => g.id === groupId);
    const item = group.items.find(i => i.id === itemId);
    item.value = item.quantity * item.price;
}

function updateGroupField(groupId, field, value) {
    const group = state.groups.find(g => g.id === groupId);
    group[field] = value;
    if (field === 'type') {
        // Adjust default currency based on type
        if (value === 'us_stock' || value === 'bond') group.currency = 'USD';
        else group.currency = 'TWD';
        renderInputs();
    }
    updateCalculations();
}

// Rendering
function renderInputs() {
    assetsContainer.innerHTML = '';
    state.groups.forEach(group => {
        const groupEl = createGroupCard(group);
        assetsContainer.appendChild(groupEl);
    });

    liabilitiesContainer.innerHTML = '';
    state.liabilities.forEach(l => {
        const row = createLiabilityRow(l);
        liabilitiesContainer.appendChild(row);
    });

    lucide.createIcons();
}

function createGroupCard(group) {
    const div = document.createElement('div');
    div.className = 'glass-panel asset-group-card';

    const groupTotalTWD = calculateGroupTotal(group);

    div.innerHTML = `
        <div class="group-header">
            <div class="group-title-row">
                <input type="text" class="group-name-input" value="${group.name}" onchange="updateGroupField('${group.id}', 'name', this.value)">
                <select class="type-select-sm" onchange="updateGroupField('${group.id}', 'type', this.value)">
                    <option value="us_stock" ${group.type === 'us_stock' ? 'selected' : ''}>美股</option>
                    <option value="tw_stock" ${group.type === 'tw_stock' ? 'selected' : ''}>台股</option>
                    <option value="bond" ${group.type === 'bond' ? 'selected' : ''}>債券</option>
                    <option value="real_estate" ${group.type === 'real_estate' ? 'selected' : ''}>不動產</option>
                    <option value="cash" ${group.type === 'cash' ? 'selected' : ''}>現金/其他</option>
                </select>
                <div class="group-total-badge">
                    TWD $${formatNumber(groupTotalTWD)}
                </div>
                <button class="btn-icon-sm" onclick="removeGroup('${group.id}')"><i data-lucide="x"></i></button>
            </div>
            <div class="group-meta">
                計價幣別: <span class="currency-tag">${group.currency}</span>
                ${group.currency === 'USD' ? `<small>(匯率: ${state.usdRate})</small>` : ''}
            </div>
        </div>
        <div class="item-list">
            ${group.items.map(item => `
                <div class="item-row">
                    <div class="item-main">
                        <input type="text" class="item-name" placeholder="名稱" value="${item.name}" onchange="updateItemField('${group.id}', ${item.id}, 'name', this.value)">
                        <input type="text" class="item-ticker" placeholder="代號" value="${item.ticker}" onchange="updateItemField('${group.id}', ${item.id}, 'ticker', this.value.toUpperCase())">
                        <button class="btn-sync" onclick="fetchPrice('${group.id}', ${item.id})"><i data-lucide="refresh-cw"></i></button>
                    </div>
                    <div class="item-values">
                        <div class="val-col">
                            <label>數量</label>
                            <input type="text" value="${formatNumber(item.quantity)}" onfocus="unformatInput(this)" onblur="updateItemField('${group.id}', ${item.id}, 'quantity', this.value); formatInputDisplay(this)">
                        </div>
                        <div class="val-col">
                            <label>市價 (${group.currency})</label>
                            <input type="text" value="${formatNumber(item.price, true)}" onfocus="unformatInput(this)" onblur="updateItemField('${group.id}', ${item.id}, 'price', this.value); formatInputDisplay(this, null, true)">
                        </div>
                        <div class="val-col result">
                            <label>總額 (TWD)</label>
                            <div class="item-total-val">$${formatNumber(convertTWD(item.value, group.currency))}</div>
                        </div>
                        <button class="btn-remove-sm" onclick="removeItem('${group.id}', ${item.id})"><i data-lucide="trash-2"></i></button>
                    </div>
                    ${item.error ? `<div class="item-error">${item.error}</div>` : ''}
                </div>
            `).join('')}
        </div>
        <button class="btn-add-item" onclick="addItem('${group.id}')">
            <i data-lucide="plus-circle"></i> 新增個股/項目
        </button>
    `;
    return div;
}

function createLiabilityRow(l) {
    const div = document.createElement('div');
    div.className = 'input-row';
    div.innerHTML = `
        <input type="text" value="${l.name}" onchange="updateLiabilityField(${l.id}, 'name', this.value)">
        <div class="currency-input">
            <span>$</span>
            <input type="text" value="${formatNumber(l.value)}" onfocus="unformatInput(this)" onblur="updateLiabilityValue(${l.id}, this.value, this)">
        </div>
        <button class="btn-remove" onclick="removeLiability(${l.id})">
            <i data-lucide="trash-2"></i>
        </button>
    `;
    return div;
}

// Calculations
function calculateGroupTotal(group) {
    return group.items.reduce((sum, item) => sum + convertTWD(item.value, group.currency), 0);
}

function convertTWD(value, currency) {
    if (currency === 'USD') return value * state.usdRate;
    return value;
}

function updateCalculations() {
    const totalAssets = state.groups.reduce((sum, g) => sum + calculateGroupTotal(g), 0);
    const totalLiabilities = state.liabilities.reduce((sum, l) => sum + l.value, 0);
    const netWorth = totalAssets - totalLiabilities;
    const fireTarget = state.annualExpense * 25;

    let progress = fireTarget > 0 ? (netWorth / fireTarget) * 100 : 0;

    elNetWorth.innerText = '$' + formatNumber(netWorth);
    elFireTarget.innerText = '$' + formatNumber(fireTarget);
    elProgress.innerText = progress.toFixed(1) + '%';
    elProgressFill.style.width = Math.min(Math.max(progress, 0), 100) + '%';

    updateChart();
    saveState();
}

function formatNumber(num, isPrice = false) {
    if (num === undefined || num === null) return '0';
    return Number(num).toLocaleString('en-US', {
        maximumFractionDigits: isPrice ? 2 : 0,
        minimumFractionDigits: 0
    });
}

function unformatInput(el) {
    let val = el.value.replace(/,/g, '');
    el.value = val === '0' ? '' : val;
    el.select();
}

function formatInputDisplay(el, num = null, isPrice = false) {
    if (num === null) num = parseFloat(el.value.replace(/,/g, '')) || 0;
    el.value = formatNumber(num, isPrice);
}

function setupNumberInput(el, callback) {
    el.addEventListener('focus', () => unformatInput(el));
    el.addEventListener('blur', (e) => {
        const val = parseFloat(e.target.value.replace(/,/g, '')) || 0;
        formatInputDisplay(e.target, val);
        callback(val);
    });
}

function updateLiabilityField(id, field, value) {
    const l = state.liabilities.find(i => i.id === id);
    if (l) l[field] = value;
    updateCalculations();
}

function updateLiabilityValue(id, value, el) {
    const l = state.liabilities.find(i => i.id === id);
    if (l) {
        l.value = parseFloat(value.replace(/,/g, '')) || 0;
        formatInputDisplay(el, l.value);
        updateCalculations();
    }
}

function removeLiability(id) {
    state.liabilities = state.liabilities.filter(l => l.id !== id);
    renderInputs();
    updateCalculations();
}

function addLiability() {
    state.liabilities.push({ id: Date.now(), name: '新負債', value: 0 });
    renderInputs();
    updateCalculations();
}

// Chart
function updateChart() {
    const ctx = document.getElementById('assetsChart').getContext('2d');
    const labels = state.groups.map(g => g.name);
    const data = state.groups.map(g => calculateGroupTotal(g));

    if (assetsChart) {
        assetsChart.data.labels = labels;
        assetsChart.data.datasets[0].data = data;
        assetsChart.update();
    } else {
        assetsChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{ data, backgroundColor: CHART_COLORS, borderWidth: 0 }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'right', labels: { color: '#ccc' } }
                }
            }
        });
    }
}

init();
