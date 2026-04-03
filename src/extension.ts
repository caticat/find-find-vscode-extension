import * as vscode from 'vscode';
import { InputViewProvider } from './inputViewProvider';
import { ResultProvider } from './resultProvider';

export function activate(context: vscode.ExtensionContext) {
    const resultProvider = new ResultProvider();

    // 注册 TreeView（结果区）
    const treeView = vscode.window.createTreeView('findFind.resultsView', {
        treeDataProvider: resultProvider,
        showCollapseAll: true
    });

    // 注册 WebviewView（输入区）
    const inputProvider = new InputViewProvider(context.extensionUri, resultProvider);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('findFind.inputView', inputProvider)
    );

    // 注册点击匹配行跳转命令
    context.subscriptions.push(
        vscode.commands.registerCommand('findFind.openMatch', async (filePath: string, lineIndex: number) => {
            const doc = await vscode.workspace.openTextDocument(filePath);
            const editor = await vscode.window.showTextDocument(doc);
            const pos = new vscode.Position(lineIndex, 0);
            editor.selection = new vscode.Selection(pos, pos);
            editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
        })
    );

    context.subscriptions.push(treeView);
}

export function deactivate() {}
