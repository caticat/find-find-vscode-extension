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
            container.innerHTML = '<div class="status-msg">无匹配结果</div>';
            return;
        }

        const parts = [];

        // 状态行 + 展开/折叠全部按钮
        let statusText = `找到 ${total} 处匹配，共 ${results.length} 个文件`;
        if (truncated) {
            statusText += `（已截断，仅显示前 ${maxResults} 条）`;
        }
        parts.push(
            `<div class="status-bar">` +
            `<span class="status-msg">${escapeHtml(statusText)}</span>` +
            `<span class="collapse-btns">` +
            `<button class="btn-text btn-expand-all" title="展开全部">展开</button>` +
            `<button class="btn-text btn-collapse-all" title="折叠全部">折叠</button>` +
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
            document.getElementById('results').innerHTML = '<div class="status-msg">搜索中...</div>';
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
        dir.textContent = '正向';
        dir.addEventListener('click', () => {
            const isExclude = dir.classList.toggle('active');
            dir.textContent = isExclude ? '反向' : '正向';
            triggerSearch();
        });

        const comb = document.createElement('button');
        comb.className = 'toggle toggle-combinator';
        comb.textContent = 'AND';
        if (isFirst) {
            comb.style.visibility = 'hidden';
        }
        comb.addEventListener('click', () => {
            const isOr = comb.classList.toggle('active');
            comb.textContent = isOr ? 'OR' : 'AND';
            triggerSearch();
        });

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'query';
        input.addEventListener('input', triggerSearch);
        // 阻止复制/粘贴/剪切快捷键被 VSCode 捕获
        input.addEventListener('keydown', (e) => { e.stopPropagation(); });

        const cas = document.createElement('button');
        cas.className = 'toggle toggle-case';
        cas.textContent = 'Aa';
        cas.title = '大小写敏感';
        cas.addEventListener('click', () => { cas.classList.toggle('active'); triggerSearch(); });

        const word = document.createElement('button');
        word.className = 'toggle toggle-word';
        word.textContent = 'ab';
        word.title = '全词匹配';
        word.addEventListener('click', () => { word.classList.toggle('active'); triggerSearch(); });

        const regex = document.createElement('button');
        regex.className = 'toggle toggle-regex';
        regex.textContent = '.*';
        regex.title = '正则表达式';
        regex.addEventListener('click', () => { regex.classList.toggle('active'); triggerSearch(); });

        const addBtn = document.createElement('button');
        addBtn.className = 'btn-icon';
        addBtn.textContent = '+';
        addBtn.title = '在下方添加一行';
        addBtn.addEventListener('click', () => {
            const newRow = createRow(false);
            row.after(newRow);
            updateRemoveButtons();
            newRow.querySelector('.query').focus();
        });

        const removeBtn = document.createElement('button');
        removeBtn.className = 'btn-icon';
        removeBtn.textContent = '−';
        removeBtn.title = '删除此行';
        removeBtn.addEventListener('click', () => {
            row.remove();
            updateRemoveButtons();
            updateFirstRowCombinator();
            triggerSearch();
        });

        row.append(dir, comb, input, cas, word, regex, addBtn, removeBtn);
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
            document.querySelectorAll('.query').forEach(i => { i.value = ''; });
            document.getElementById('file-filter').value = '';
            clearTimeout(debounceTimer);
            document.getElementById('results').innerHTML = '';
            vscode.postMessage({ type: 'search', rows: getRows(), scope: getScope(), fileFilter: '' });
        });

        document.getElementById('toggle-scope').addEventListener('click', () => {
            const el = document.getElementById('toggle-scope');
            const isFile = el.classList.toggle('active');
            el.textContent = isFile ? '当前文件' : '工作区';
            triggerSearch();
        });

        document.getElementById('file-filter').addEventListener('input', triggerSearch);
        document.getElementById('file-filter').addEventListener('keydown', (e) => { e.stopPropagation(); });
    }

    init();
})();
