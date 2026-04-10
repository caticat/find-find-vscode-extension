import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { filterResults, mergeResults, searchWithRipgrep } from './searchEngine';
import { WebviewMessage, SearchRow, SearchResult } from './types';

interface LayerCache {
    key: string;
    results: SearchResult[];
}

export class InputViewProvider implements vscode.WebviewViewProvider {
    private layerCache: (LayerCache | null)[] = [];
    private cachedScope: 'workspace' | 'file' = 'workspace';
    private cachedFileFilter: string = '';
    private webviewView: vscode.WebviewView | undefined;

    constructor(private readonly extensionUri: vscode.Uri) {}

    resolveWebviewView(webviewView: vscode.WebviewView) {
        this.webviewView = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')]
        };
        webviewView.webview.html = this._getHtml(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
            if (msg.type === 'openFile') {
                const { filePath, line } = msg;
                const existing = vscode.workspace.textDocuments.find(d => d.uri.fsPath === filePath);
                const doc = existing ?? await vscode.workspace.openTextDocument(filePath);
                const editor = await vscode.window.showTextDocument(doc, { preview: false });
                const pos = new vscode.Position(line, 0);
                editor.selection = new vscode.Selection(pos, pos);
                editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
                return;
            }

            if (msg.type !== 'search') { return; }

            const validRows = msg.rows.filter(r => r.query.trim() !== '');
            if (validRows.length === 0) {
                this.layerCache = [];
                webviewView.webview.postMessage({ type: 'results', results: [], truncated: false, total: 0 });
                return;
            }

            webviewView.webview.postMessage({ type: 'loading' });
            const config = vscode.workspace.getConfiguration('findFind');
            const maxResults: number = config.get('maxResults', 1000);

            try {
                const { results, truncated } = await this._computeLayers(validRows, msg.scope, maxResults, msg.fileFilter ?? '');
                const total = results.reduce((s, r) => s + r.matches.length, 0);
                webviewView.webview.postMessage({ type: 'results', results, truncated, total, maxResults });
            } catch (e) {
                webviewView.webview.postMessage({ type: 'results', results: [], truncated: false, total: 0 });
            }
        });
    }

    private async _computeLayers(
        rows: SearchRow[],
        scope: 'workspace' | 'file',
        maxResults: number,
        fileFilter: string = ''
    ): Promise<{ results: SearchResult[]; truncated: boolean }> {
        if (scope !== this.cachedScope || fileFilter !== this.cachedFileFilter) {
            this.layerCache = [];
            this.cachedScope = scope;
            this.cachedFileFilter = fileFilter;
        }

        let invalidFrom = rows.length;
        for (let i = 0; i < rows.length; i++) {
            const key = JSON.stringify(rows[i]);
            if (!this.layerCache[i] || this.layerCache[i]!.key !== key) {
                invalidFrom = i;
                break;
            }
        }

        this.layerCache = this.layerCache.slice(0, invalidFrom);

        for (let i = invalidFrom; i < rows.length; i++) {
            const row = rows[i];
            const key = JSON.stringify(row);
            let results: SearchResult[];

            if (i === 0) {
                const limit = row.direction === 'exclude' ? maxResults : 0;
                results = await searchWithRipgrep(row, scope, fileFilter, limit);
            } else if (row.combinator === 'OR') {
                const orRow = { ...row, combinator: 'AND' as const };
                const limit = orRow.direction === 'exclude' ? maxResults : 0;
                const orResults = await searchWithRipgrep(orRow, scope, fileFilter, limit);
                const prev = this.layerCache[i - 1]!.results;
                results = mergeResults(prev, orResults);
            } else {
                const prev = this.layerCache[i - 1]!.results;
                results = filterResults(prev, row);
            }

            this.layerCache[i] = { key, results };
        }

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
        const codiconUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'codicon.css'));
        const codiconTtfUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'codicon.ttf'));
        const nonce = crypto.randomBytes(16).toString('hex');

        let html = fs.readFileSync(
            path.join(this.extensionUri.fsPath, 'media', 'index.html'),
            'utf8'
        );
        html = html
            .replace(/\{\{cspSource\}\}/g, webview.cspSource)
            .replace(/\{\{nonce\}\}/g, nonce)
            .replace(/\{\{styleUri\}\}/g, styleUri.toString())
            .replace(/\{\{scriptUri\}\}/g, scriptUri.toString())
            .replace(/\{\{codiconUri\}\}/g, codiconUri.toString())
            .replace(/\{\{codiconTtfUri\}\}/g, codiconTtfUri.toString());
        return html;
    }
}
