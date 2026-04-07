# Bug Fix Plan - 2026-04-03

## 问题概述
1. `.vscodeignore` 中的 `src/**` 排除了 `src/webview/` 下的 Webview 资源文件，导致插件安装后 Webview 空白
2. `buildRegex` 对非法正则缺乏保护，可能导致异常
3. `truncated` 假阳性：`runSearchChain` 返回值未包含 truncated 标志，`inputViewProvider.ts` 自己重新计算可能不准确

## Todo 列表

- [ ] 1. 创建 media/ 目录，复制三个 Webview 文件
- [ ] 2. 删除 src/webview/ 目录下的三个文件
- [ ] 3. 更新 src/inputViewProvider.ts 中的路径引用
- [ ] 4. 确认 .vscodeignore 中没有 media/ 规则
- [ ] 5. 修复 src/searchEngine.ts buildRegex 添加 try/catch
- [ ] 6. 修改 runSearchChain 返回 { results, truncated }
- [ ] 7. 更新 inputViewProvider.ts 使用新返回值
- [ ] 8. 编译确认无报错
- [ ] 9. 重新打包
- [ ] 10. 确认 media/ 在打包内容中
- [ ] 11. Git commit

## Review

### 完成情况
所有 11 个 Todo 项均已完成。

### 修改内容
1. **问题1（Webview 资源文件）**：将 `src/webview/` 下三个文件（index.html/style.css/main.js）移动到 `media/` 目录，并更新 `src/inputViewProvider.ts` 中三处路径引用（localResourceRoots、webviewDir、readFileSync 路径）。
2. **问题2（非法正则保护）**：在 `src/searchEngine.ts` 的 `buildRegex` 函数中添加 try/catch，非法正则时返回 `/(?!)/g`。
3. **问题3（truncated 假阳性）**：修改 `runSearchChain` 返回类型为 `{ results, truncated }`，内部用 `truncated` 变量精确标记截断状态；更新 `inputViewProvider.ts` 使用解构赋值，删除了重复计算 `total` 的冗余代码。

### 编译和打包
- 编译无报错
- 打包成功，`media/` 目录（含三个文件）已出现在 .vsix 内容中
- Commit: `e2efbdb`
