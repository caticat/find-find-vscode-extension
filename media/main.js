// @ts-nocheck
(function () {
    const vscode = acquireVsCodeApi();

    let debounceTimer = null;

    function getRows() {
        return Array.from(document.querySelectorAll('.row')).map((row, i) => ({
            query: row.querySelector('.query').value,
            direction: row.querySelector('.toggle-direction').classList.contains('active') ? 'exclude' : 'include',
            combinator: i === 0 ? 'AND' : (row.querySelector('.toggle-combinator').classList.contains('active') ? 'OR' : 'AND'),
            caseSensitive: row.querySelector('.toggle-case').classList.contains('active'),
            wholeWord: row.querySelector('.toggle-word').classList.contains('active'),
            useRegex: row.querySelector('.toggle-regex').classList.contains('active'),
        }));
    }

    function getScope() {
        return document.getElementById('toggle-scope').classList.contains('active') ? 'file' : 'workspace';
    }

    function getFileFilter() {
        return document.getElementById('file-filter').value.trim();
    }

    function triggerSearch() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            vscode.postMessage({ type: 'search', rows: getRows(), scope: getScope(), fileFilter: getFileFilter() });
        }, 600);
    }

    // ── 结果渲染 ──

    function escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function renderResults(results, truncated, total, maxResults) {
        const container = document.getElementById('results');
        if (results.length === 0) {
            container.innerHTML = '<div class="status-msg">No results</div>';
            return;
        }

        const parts = [];

        // Status line + expand/collapse buttons
        let statusText = `${total} matches in ${results.length} files`;
        if (truncated) {
            statusText += ` (truncated, showing first ${maxResults})`;
        }
        parts.push(
            `<div class="status-bar">` +
            `<span class="status-msg">${escapeHtml(statusText)}</span>` +
            `<span class="collapse-btns">` +
            `<button class="btn-text btn-expand-all" title="Expand all">Expand All</button>` +
            `<button class="btn-text btn-collapse-all" title="Collapse all">Collapse All</button>` +
            `</span>` +
            `</div>`
        );

        // 每个文件组
        for (const file of results) {
            const fileName = file.filePath.replace(/\\/g, '/').split('/').pop();
            const fileDir = file.filePath.replace(/\\/g, '/').split('/').slice(0, -1).join('/');

            const lineItems = file.matches.map(m => {
                const safeContent = escapeHtml(m.content.trim());
                return `<div class="match-line" data-path="${escapeHtml(file.filePath)}" data-line="${m.line - 1}">` +
                    `<span class="line-num">${m.line}</span>` +
                    `<span class="line-sep">│</span>` +
                    `<span class="line-content">${safeContent}</span>` +
                    `</div>`;
            }).join('');

            parts.push(
                `<div class="file-group">` +
                `<div class="file-header">` +
                `<span class="file-arrow">▾</span>` +
                `<span class="file-name">${escapeHtml(fileName)}</span>` +
                `<span class="file-dir">${escapeHtml(fileDir)}</span>` +
                `<span class="file-count">${file.matches.length}</span>` +
                `</div>` +
                `<div class="file-lines">${lineItems}</div>` +
                `</div>`
            );
        }

        container.innerHTML = parts.join('');
    }

    // 事件委托：点击行跳转 / 点击文件头折叠 / 展开折叠全部
    document.getElementById('results').addEventListener('click', (e) => {
        // 展开全部
        if (e.target.closest('.btn-expand-all')) {
            document.querySelectorAll('#results .file-group').forEach(g => {
                g.querySelector('.file-lines').style.display = '';
                g.querySelector('.file-arrow').textContent = '▾';
            });
            return;
        }
        // 折叠全部
        if (e.target.closest('.btn-collapse-all')) {
            document.querySelectorAll('#results .file-group').forEach(g => {
                g.querySelector('.file-lines').style.display = 'none';
                g.querySelector('.file-arrow').textContent = '▸';
            });
            return;
        }
        // 点击文件头折叠/展开
        const header = e.target.closest('.file-header');
        if (header) {
            const lines = header.nextElementSibling;
            const arrow = header.querySelector('.file-arrow');
            const collapsed = lines.style.display === 'none';
            lines.style.display = collapsed ? '' : 'none';
            arrow.textContent = collapsed ? '▾' : '▸';
            return;
        }
        // 点击行跳转
        const line = e.target.closest('.match-line');
        if (!line) { return; }
        vscode.postMessage({
            type: 'openFile',
            filePath: line.dataset.path,
            line: parseInt(line.dataset.line, 10),
        });
    });

    // 接收来自 extension 的消息
    window.addEventListener('message', (event) => {
        const msg = event.data;
        if (msg.type === 'loading') {
            document.getElementById('results').innerHTML = '<div class="status-msg">Searching...</div>';
        } else if (msg.type === 'results') {
            renderResults(msg.results, msg.truncated, msg.total, msg.maxResults);
        }
    });

    // ── 输入区 ──

    function createRow(isFirst) {
        const row = document.createElement('div');
        row.className = 'row';

        const dir = document.createElement('button');
        dir.className = 'toggle toggle-direction';
        dir.innerHTML = '<span class="codicon codicon-pass"></span>';
        dir.title = 'Include';
        dir.addEventListener('click', () => {
            const isExclude = dir.classList.toggle('active');
            dir.innerHTML = isExclude
                ? '<span class="codicon codicon-circle-slash"></span>'
                : '<span class="codicon codicon-pass"></span>';
            dir.title = isExclude ? 'Exclude' : 'Include';
            triggerSearch();
        });

        const comb = document.createElement('button');
        comb.className = 'toggle toggle-combinator';
        comb.textContent = '&&';
        if (isFirst) {
            comb.style.visibility = 'hidden';
        }
        comb.addEventListener('click', () => {
            const isOr = comb.classList.toggle('active');
            comb.textContent = isOr ? '||' : '&&';
            triggerSearch();
        });

        // Input wrapper
        const wrap = document.createElement('div');
        wrap.className = 'input-wrap';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'query';
        input.addEventListener('input', triggerSearch);
        input.addEventListener('keydown', (e) => { e.stopPropagation(); });

        // Inner toggle buttons
        const innerToggles = document.createElement('span');
        innerToggles.className = 'inner-toggles';

        const cas = document.createElement('button');
        cas.className = 'inner-toggle toggle-case';
        cas.textContent = 'Aa';
        cas.title = 'Case sensitive';
        cas.addEventListener('click', () => { cas.classList.toggle('active'); triggerSearch(); });

        const word = document.createElement('button');
        word.className = 'inner-toggle toggle-word';
        word.textContent = 'ab';
        word.title = 'Whole word';
        word.addEventListener('click', () => { word.classList.toggle('active'); triggerSearch(); });

        const regex = document.createElement('button');
        regex.className = 'inner-toggle toggle-regex';
        regex.textContent = '.*';
        regex.title = 'Use regex';
        regex.addEventListener('click', () => { regex.classList.toggle('active'); triggerSearch(); });

        innerToggles.append(cas, word, regex);
        wrap.append(input, innerToggles);

        const addBtn = document.createElement('button');
        addBtn.className = 'btn-icon';
        addBtn.textContent = '+';
        addBtn.title = 'Add row below';
        addBtn.addEventListener('click', () => {
            const newRow = createRow(false);
            row.after(newRow);
            updateRemoveButtons();
            newRow.querySelector('.query').focus();
        });

        const removeBtn = document.createElement('button');
        removeBtn.className = 'btn-icon';
        removeBtn.textContent = '−';
        removeBtn.title = 'Remove row';
        removeBtn.addEventListener('click', () => {
            row.remove();
            updateRemoveButtons();
            updateFirstRowCombinator();
            triggerSearch();
        });

        row.append(dir, comb, wrap, addBtn, removeBtn);
        return row;
    }

    function updateRemoveButtons() {
        const rows = document.querySelectorAll('.row');
        rows.forEach(r => {
            r.querySelector('.btn-icon:last-child').disabled = rows.length === 1;
        });
    }

    function updateFirstRowCombinator() {
        const firstRow = document.querySelector('.row');
        if (firstRow) {
            firstRow.querySelector('.toggle-combinator').style.visibility = 'hidden';
        }
    }

    function init() {
        const rowsContainer = document.getElementById('rows');
        rowsContainer.appendChild(createRow(true));
        updateRemoveButtons();

        document.getElementById('btn-clear').addEventListener('click', () => {
            // Remove all rows except the first
            const allRows = document.querySelectorAll('#rows .row');
            allRows.forEach((r, i) => { if (i > 0) { r.remove(); } });
            // Clear first row query
            document.querySelector('#rows .row .query').value = '';
            document.getElementById('file-filter').value = '';
            updateRemoveButtons();
            updateFirstRowCombinator();
            clearTimeout(debounceTimer);
            document.getElementById('results').innerHTML = '';
            vscode.postMessage({ type: 'search', rows: getRows(), scope: getScope(), fileFilter: '' });
        });

        document.getElementById('toggle-scope').addEventListener('click', () => {
            const el = document.getElementById('toggle-scope');
            const isFile = el.classList.toggle('active');
            el.textContent = isFile ? 'Current File' : 'Workspace';
            triggerSearch();
        });

        document.getElementById('file-filter').addEventListener('input', triggerSearch);
        document.getElementById('file-filter').addEventListener('keydown', (e) => { e.stopPropagation(); });
    }

    init();
})();
