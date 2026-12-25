const state = {
    q: '',
    category: '',
    minDrop: '0',
    sort: 'drop',
    page: 1,
    pages: 1,
    loading: false,
};

const els = {
    grid: document.getElementById('deal-grid'),
    chips: document.getElementById('category-chips'),
    count: document.getElementById('result-count'),
    loadMore: document.getElementById('load-more'),
    note: document.getElementById('feed-note'),
    q: document.getElementById('q'),
    qMobile: document.getElementById('q-mobile'),
    minDrop: document.getElementById('min-drop'),
    sort: document.getElementById('sort'),
    statTotal: document.getElementById('stat-total'),
    statBest: document.getElementById('stat-best'),
    statAvg: document.getElementById('stat-avg'),
    statUpdated: document.getElementById('stat-updated'),
};

function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function money(value, marketplace) {
    if (value == null || Number.isNaN(Number(value))) return '—';
    const currency = marketplace === 'GB' || marketplace === 'UK' ? '£' : '€';
    return `${currency}${Number(value).toFixed(2)}`;
}

function relativeTime(iso) {
    if (!iso) return 'Updated continuously';
    const stamp = iso.endsWith('Z') ? iso : `${iso}Z`;
    const delta = Date.now() - new Date(stamp).getTime();
    if (!Number.isFinite(delta) || delta < 0) return 'Updated just now';
    const minutes = Math.round(delta / 60000);
    if (minutes < 1) return 'Updated just now';
    if (minutes < 60) return `Updated ${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `Updated ${hours}h ago`;
    return `Updated ${Math.round(hours / 24)}d ago`;
}

function scoreLabel(score, drop) {
    if (score != null && score !== 50) {
        if (score >= 75) return `Excellent · ${score}`;
        if (score >= 60) return `Strong · ${score}`;
        return `Deal score · ${score}`;
    }
    if (drop >= 50) return 'Deep drop';
    return 'Price-checked';
}

function skeletonCards(count = 8) {
    return Array.from({ length: count }, () => `
        <article class="deal-card is-skeleton" aria-hidden="true">
            <div class="deal-media"></div>
            <div class="deal-body">
                <div class="skel skel-sm"></div>
                <div class="skel skel-lg"></div>
                <div class="skel skel-md"></div>
            </div>
        </article>
    `).join('');
}

function emptyState() {
    return `
        <div class="empty-state">
            <h3>No deals match those filters</h3>
            <p>Try a broader search, a smaller minimum drop, or another category. New drops land as the tracker keeps scanning.</p>
            <button type="button" class="btn btn-ghost" id="reset-filters">Reset filters</button>
        </div>
    `;
}

function dealCard(deal) {
    const drop = Number(deal.drop_percent) || 0;
    const title = deal.title || 'Amazon deal';
    const url = deal.url || '#';
    const image = deal.image
        ? `<img src="${escapeHtml(deal.image)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async">`
        : `<div class="deal-fallback" aria-hidden="true">No image</div>`;
    const was = deal.was_price != null && deal.current_price != null && deal.was_price > deal.current_price
        ? `<s>${money(deal.was_price, deal.marketplace)}</s>`
        : '';
    const save = drop > 0 ? `<span class="save-pill">Save ${Math.round(drop)}%</span>` : '';
    const seller = deal.seller_name
        ? `<span class="seller">${escapeHtml(deal.seller_name)}</span>`
        : '';

    return `
        <article class="deal-card">
            <a class="deal-media" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer sponsored">
                ${image}
                ${drop > 0 ? `<span class="drop-badge">−${Math.round(drop)}%</span>` : ''}
            </a>
            <div class="deal-body">
                <p class="deal-cat">${escapeHtml(deal.category_label || 'Amazon')}</p>
                <h3><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer sponsored">${escapeHtml(title)}</a></h3>
                <div class="deal-price">
                    <strong>${money(deal.current_price, deal.marketplace)}</strong>
                    ${was}
                    ${save}
                </div>
                <div class="deal-meta">
                    <span class="score-pill">${escapeHtml(scoreLabel(deal.score, drop))}</span>
                    ${seller}
                </div>
                <a class="deal-cta" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer sponsored">View on Amazon</a>
            </div>
        </article>
    `;
}

function renderChips(categories) {
    const current = state.category;
    const buttons = [
        `<button type="button" class="chip${current ? '' : ' is-active'}" data-category="">All deals</button>`,
        ...categories.slice(0, 12).map((cat) => `
            <button type="button" class="chip${current === cat.id ? ' is-active' : ''}" data-category="${escapeHtml(cat.id)}">
                ${escapeHtml(cat.label)} <span>${cat.count}</span>
            </button>
        `),
    ];
    els.chips.innerHTML = buttons.join('');
}

function syncSearchInputs(value) {
    if (els.q && els.q.value !== value) els.q.value = value;
    if (els.qMobile && els.qMobile.value !== value) els.qMobile.value = value;
}

async function loadDeals({ append = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    if (!append) {
        els.grid.innerHTML = skeletonCards();
        els.loadMore.hidden = true;
        els.note.textContent = '';
    } else {
        els.loadMore.disabled = true;
        els.loadMore.textContent = 'Loading…';
    }

    const params = new URLSearchParams({
        q: state.q,
        category: state.category,
        min_drop: state.minDrop,
        sort: state.sort,
        page: String(state.page),
        per_page: '24',
    });

    try {
        const res = await fetch(`/api/public/deals?${params.toString()}`);
        if (!res.ok) throw new Error(`Could not load deals (${res.status})`);
        const data = await res.json();
        const deals = data.deals || [];
        state.pages = data.pages || 1;

        if (!append) renderChips(data.categories || []);

        if (!append && deals.length === 0) {
            els.grid.innerHTML = emptyState();
            document.getElementById('reset-filters')?.addEventListener('click', resetFilters);
        } else if (append) {
            els.grid.insertAdjacentHTML('beforeend', deals.map(dealCard).join(''));
        } else {
            els.grid.innerHTML = deals.map(dealCard).join('');
        }

        const total = data.total || 0;
        els.count.textContent = total === 1 ? '1 deal' : `${total.toLocaleString()} deals`;
        const shown = Math.min(state.page * 24, total);
        els.loadMore.hidden = shown >= total || deals.length === 0;
        els.note.textContent = total
            ? `Showing ${Math.min(state.page * 24, total).toLocaleString()} of ${total.toLocaleString()}`
            : '';

        const stats = data.stats || {};
        els.statTotal.textContent = (stats.total_deals || 0).toLocaleString();
        els.statBest.textContent = stats.best_drop ? `${Math.round(stats.best_drop)}%` : '—';
        els.statAvg.textContent = stats.avg_drop ? `${Math.round(stats.avg_drop)}%` : '—';
        els.statUpdated.textContent = relativeTime(stats.updated_at);
    } catch (err) {
        if (!append) {
            els.grid.innerHTML = `
                <div class="empty-state">
                    <h3>The deal feed is unavailable</h3>
                    <p>${escapeHtml(err.message || 'Please try again in a moment.')}</p>
                    <button type="button" class="btn btn-ghost" id="retry-feed">Try again</button>
                </div>
            `;
            document.getElementById('retry-feed')?.addEventListener('click', () => loadDeals());
        }
        els.count.textContent = 'Feed unavailable';
    } finally {
        state.loading = false;
        els.loadMore.disabled = false;
        els.loadMore.textContent = 'Load more deals';
    }
}

function resetFilters() {
    state.q = '';
    state.category = '';
    state.minDrop = '0';
    state.sort = 'drop';
    state.page = 1;
    syncSearchInputs('');
    els.minDrop.value = '0';
    els.sort.value = 'recent';
    loadDeals();
}

function applySearch(value) {
    state.q = value.trim();
    state.page = 1;
    syncSearchInputs(state.q);
    loadDeals();
}

let searchTimer = null;
function onSearchInput(event) {
    const value = event.target.value;
    syncSearchInputs(value);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applySearch(value), 220);
}

els.q?.addEventListener('input', onSearchInput);
els.qMobile?.addEventListener('input', onSearchInput);
document.getElementById('header-search')?.addEventListener('submit', (event) => {
    event.preventDefault();
    applySearch(els.q.value);
    document.getElementById('deals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

els.minDrop?.addEventListener('change', () => {
    state.minDrop = els.minDrop.value;
    state.page = 1;
    loadDeals();
});

els.sort?.addEventListener('change', () => {
    state.sort = els.sort.value;
    state.page = 1;
    loadDeals();
});

els.chips?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-category]');
    if (!chip) return;
    state.category = chip.getAttribute('data-category') || '';
    state.page = 1;
    loadDeals();
});

els.loadMore?.addEventListener('click', () => {
    if (state.page >= state.pages) return;
    state.page += 1;
    loadDeals({ append: true });
});

els.grid?.querySelectorAll('img').forEach(() => {});
document.addEventListener('error', (event) => {
    const img = event.target;
    if (img && img.tagName === 'IMG' && img.closest('.deal-media')) {
        img.replaceWith(Object.assign(document.createElement('div'), {
            className: 'deal-fallback',
            textContent: 'No image',
        }));
    }
}, true);

loadDeals();
