import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { runSearchChain } from './searchEngine';
import { ResultProvider } from './resultProvider';
import { WebviewMessage } from './types';

export class InputViewProvider implements vscode.WebviewViewProvider {
    constructor(
        private readonly extensionUri: vscode.Uri,
        private readonly resultProvider: ResultProvider
    ) {}

    resolveWebviewView(webviewView: vscode.WebviewView) {
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'src', 'webview')]
        };
        webviewView.webview.html = this._getHtml(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
            if (msg.type !== 'search') { return; }

            const hasQuery = msg.rows.some(r => r.query.trim() !== '');
            if (!hasQuery) {
                this.resultProvider.clear();
                return;
            }

            this.resultProvider.setLoading(true);
            const config = vscode.workspace.getConfiguration('findFind');
            const maxResults: number = config.get('maxResults', 1000);

            try {
                const results = await runSearchChain(msg.rows, msg.scope, maxResults);
                const total = results.reduce((s, r) => s + r.matches.length, 0);
                this.resultProvider.setResults(results, total >= maxResults, maxResults);
            } catch (e) {
                this.resultProvider.setResults([], false, maxResults);
            }
        });
    }

    private _getHtml(webview: vscode.Webview): string {
        const webviewDir = vscode.Uri.joinPath(this.extensionUri, 'src', 'webview');
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'style.css'));
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, 'main.js'));
        const nonce = crypto.randomBytes(16).toString('hex');

        let html = fs.readFileSync(
            path.join(this.extensionUri.fsPath, 'src', 'webview', 'index.html'),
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
