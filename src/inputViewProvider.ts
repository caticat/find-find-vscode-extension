import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { searchFiles, filterResults, mergeResults, searchWithRipgrep } from './searchEngine';
import { ResultProvider } from './resultProvider';
import { WebviewMessage, SearchRow, SearchResult } from './types';

interface LayerCache {
    key: string;          // JSON.stringify(row) — 该层输入的唯一标识
    results: SearchResult[];
}

export class InputViewProvider implements vscode.WebviewViewProvider {
    private layerCache: (LayerCache | null)[] = [];
    private cachedScope: 'workspace' | 'file' = 'workspace';

    constructor(
        private readonly extensionUri: vscode.Uri,
        private readonly resultProvider: ResultProvider
    ) {}

    resolveWebviewView(webviewView: vscode.WebviewView) {
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')]
        };
        webviewView.webview.html = this._getHtml(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
            if (msg.type !== 'search') { return; }

            const validRows = msg.rows.filter(r => r.query.trim() !== '');
            if (validRows.length === 0) {
                this.layerCache = [];
                this.resultProvider.clear();
                return;
            }

            this.resultProvider.setLoading(true);
            const config = vscode.workspace.getConfiguration('findFind');
            const maxResults: number = config.get('maxResults', 1000);

            try {
                const { results, truncated } = await this._computeLayers(validRows, msg.scope, maxResults);
                this.resultProvider.setResults(results, truncated, maxResults);
            } catch (e) {
                this.resultProvider.setResults([], false, maxResults);
            }
        });
    }

    /**
     * 按层计算搜索结果，利用缓存跳过未变化的层。
     * - 第 0 层（或 OR 层）：调用 ripgrep（searchWithRipgrep）
     * - 其他 AND 层：在内存中对上一层结果做 filterResults
     */
    private async _computeLayers(
        rows: SearchRow[],
        scope: 'workspace' | 'file',
        maxResults: number
    ): Promise<{ results: SearchResult[]; truncated: boolean }> {
        // scope 变化时清空所有缓存
        if (scope !== this.cachedScope) {
            this.layerCache = [];
            this.cachedScope = scope;
        }

        // 找到第一个缓存失效的层
        let invalidFrom = rows.length;
        for (let i = 0; i < rows.length; i++) {
            const key = JSON.stringify(rows[i]);
            if (!this.layerCache[i] || this.layerCache[i]!.key !== key) {
                invalidFrom = i;
                break;
            }
        }

        // 截断失效层之后的缓存
        this.layerCache = this.layerCache.slice(0, invalidFrom);

        // 从 invalidFrom 开始重新计算
        for (let i = invalidFrom; i < rows.length; i++) {
            const row = rows[i];
            const key = JSON.stringify(row);
            let results: SearchResult[];

            if (i === 0) {
                // 第一层：优先用 ripgrep（仅 include 方向），否则 fallback
                if (row.direction === 'include') {
                    results = await searchWithRipgrep(row, scope);
                } else {
                    results = await searchFiles(row, scope, Number.MAX_SAFE_INTEGER);
                }
            } else if (row.combinator === 'OR') {
                // OR 层：独立搜索后与上一层合并
                let orResults: SearchResult[];
                if (row.direction === 'include') {
                    orResults = await searchWithRipgrep({ ...row, combinator: 'AND' }, scope);
                } else {
                    orResults = await searchFiles({ ...row, combinator: 'AND' }, scope, Number.MAX_SAFE_INTEGER);
                }
                const prev = this.layerCache[i - 1]!.results;
                results = mergeResults(prev, orResults);
            } else {
                // AND 层：在上一层结果上做内存过滤
                const prev = this.layerCache[i - 1]!.results;
                results = filterResults(prev, row);
            }

            this.layerCache[i] = { key, results };
        }

        // 在最终结果上统一截断
        const allResults = this.layerCache[rows.length - 1]?.results ?? [];
        let total = 0;
        let truncated = false;
        const limited: SearchResult[] = [];
        for (const file of allResults) {
            const remaining = maxResults - total;
            if (remaining <= 0) { truncated = true; break; }
            if (file.matches.length <= remaining) {
                limited.push(file);
                total += file.matches.length;
            } else {
                limited.push({ filePath: file.filePath, matches: file.matches.slice(0, remaining) });
                total += remaining;
                truncated = true;
                break;
            }
        }
        return { results: limited, truncated };
    }

    private _getHtml(webview: vscode.Webview): string {
        const webviewDir = vscode.Uri.joinPath(this.extensionUri, 'media');
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'style.css'));
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'main.js'));
        const nonce = crypto.randomBytes(16).toString('hex');

        let html = fs.readFileSync(
            path.join(this.extensionUri.fsPath, 'media', 'index.html'),
            'utf8'
        );
        html = html
            .replace(/\{\{cspSource\}\}/g, webview.cspSource)
            .replace(/\{\{nonce\}\}/g, nonce)
            .replace(/\{\{styleUri\}\}/g, styleUri.toString())
            .replace(/\{\{scriptUri\}\}/g, scriptUri.toString());
        return html;
    }
}
