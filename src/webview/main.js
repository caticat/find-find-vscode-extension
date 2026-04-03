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

    function triggerSearch() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            vscode.postMessage({ type: 'search', rows: getRows(), scope: getScope() });
        }, 300);
    }

    function createRow(isFirst) {
        const row = document.createElement('div');
        row.className = 'row';

        // direction toggle
        const dir = document.createElement('button');
        dir.className = 'toggle toggle-direction';
        dir.textContent = '正向';
        dir.addEventListener('click', () => {
            const isExclude = dir.classList.toggle('active');
            dir.textContent = isExclude ? '反向' : '正向';
            triggerSearch();
        });

        // combinator toggle (only for non-first rows)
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

        // input
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'query';
        input.addEventListener('input', triggerSearch);

        // case toggle
        const cas = document.createElement('button');
        cas.className = 'toggle toggle-case';
        cas.textContent = 'Aa';
        cas.title = '大小写敏感';
        cas.addEventListener('click', () => { cas.classList.toggle('active'); triggerSearch(); });

        // word toggle
        const word = document.createElement('button');
        word.className = 'toggle toggle-word';
        word.textContent = 'ab';
        word.title = '全词匹配';
        word.addEventListener('click', () => { word.classList.toggle('active'); triggerSearch(); });

        // regex toggle
        const regex = document.createElement('button');
        regex.className = 'toggle toggle-regex';
        regex.textContent = '.*';
        regex.title = '正则表达式';
        regex.addEventListener('click', () => { regex.classList.toggle('active'); triggerSearch(); });

        // add button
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

        // remove button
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
            triggerSearch();
        });

        document.getElementById('toggle-scope').addEventListener('click', () => {
            const el = document.getElementById('toggle-scope');
            const isFile = el.classList.toggle('active');
            el.textContent = isFile ? '当前文件' : '工作区';
            triggerSearch();
        });
    }

    init();
})();
