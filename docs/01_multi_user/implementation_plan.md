# Codex Web 多用户消息署名实现计划

## 1. 目标

为共享同一个 Codex 后端的浏览器用户增加“手工身份”，并在用户消息上展示发送者：

- `username`：必填，在同一个 codex-web 后端内大小写不敏感地唯一。
- `display_name`：选填；未填写时不展示。
- `avatar_url`：选填；未填写、地址非法或图片加载失败时不展示头像。
- 有作者记录的用户消息展示作者信息。
- 历史消息、系统生成的用户消息，以及任何无法查到作者的消息，保持 Codex App 原来的渲染，不添加占位作者或默认头像。

这套能力只用于协作场景中的消息归属展示，不提供身份认证、权限控制或工作目录隔离。基于“使用者都是可信同事”的前提，任何人都可以选择一个已有 `username`；如果以后需要防冒用，应在反向代理或 SSO 层增加真正的认证，不能把本方案当作安全边界。

## 2. 总体设计

身份信息由 codex-web 自己管理，浏览器与后端通过同源接口通信，因此不依赖 JWT 示例服务，也没有跨域问题。

```text
浏览器首次访问
  -> 选择或创建手工身份
  -> username 保存到浏览器 localStorage
  -> 完整 profile 保存到后端 SQLite

发送用户消息
  -> 浏览器 IPC 桥附带当前 username（桥接元数据）
  -> codex-web 后端从请求中提取 Codex message_id
  -> 写入 message_id -> username 归属关系
  -> 原始 Codex 请求不变地转发给 app-server

展示消息历史
  -> WebView 保留并传递每条用户消息的 message_id
  -> 按 message_id 批量查询作者
  -> 有记录：展示头像/名称/username
  -> 无记录：完全沿用原 Codex 消息样式
```

作者身份只放在 codex-web 的 IPC 元数据和旁路数据库中，不拼接进 prompt，不修改用户消息文本，也不发送给模型。

## 3. 产品规则

### 3.1 用户名与资料

- 创建/选择前先对 `username` 做 `trim` 和小写归一化。
- 建议格式：`[a-z0-9][a-z0-9._-]{1,63}`，即 2～64 个字符。
- 数据库使用大小写不敏感唯一约束，避免 `Alice` 和 `alice` 成为两个用户。
- `username` 创建后不可修改；需要换用户名时创建/选择另一个身份。
- `display_name` 去除首尾空白，空字符串按 `null` 保存，建议最多 80 个字符。
- `avatar_url` 去除首尾空白，空字符串按 `null` 保存；只接受 `http:` 或 `https:`，建议最多 2048 个字符，拒绝 `data:`、`javascript:` 等协议。
- 选择已经存在的 `username` 时直接载入其资料，不用本次输入静默覆盖已有 `display_name` 或 `avatar_url`。资料修改走单独的“编辑资料”操作。

### 3.2 首次进入、切换和编辑

- 浏览器第一次访问时显示不可跳过的身份弹窗；选择或创建成功后才能发送消息。
- 浏览器只在 `localStorage` 保存所选 `username`，建议 key 为 `codex-web.identity.username`；profile 仍以后端为准。
- 刷新时使用本地 username 向后端重新获取 profile。若记录已不存在，则重新打开身份弹窗。
- 提供“编辑资料”和“切换用户”入口：
  - 编辑资料只能修改 `display_name`、`avatar_url`。
  - 切换用户清除本地选择并重新打开身份弹窗。
- 同一用户可在多个浏览器中选择相同 username，这是可信环境下支持多设备的预期行为。

### 3.3 消息上的展示

- 有 `display_name`：显示 `display_name · @username`。
- 没有 `display_name`：只显示 `@username`。
- 有可加载的 `avatar_url`：显示小头像；图片使用 `referrerPolicy="no-referrer"`。
- 没有头像或加载失败：不渲染头像节点，不使用首字母占位图。
- 找不到归属记录：作者区域整体不渲染，原消息气泡的间距、对齐和样式保持不变。
- profile 更新后，历史消息读取当前 profile，因此显示名和头像会同步更新；消息归属的 username 不变。

## 4. 数据模型

在后端增加一个独立 SQLite 数据库。建议支持 `CODEX_WEB_DATA_DIR`，默认写入 `~/.codex-web/codex-web.sqlite`，启动时自动创建目录和表。

```sql
CREATE TABLE profiles (
  username       TEXT PRIMARY KEY COLLATE NOCASE,
  display_name   TEXT,
  avatar_url     TEXT,
  created_at_ms  INTEGER NOT NULL,
  updated_at_ms  INTEGER NOT NULL
);

CREATE TABLE message_authors (
  message_id     TEXT PRIMARY KEY,
  username       TEXT NOT NULL REFERENCES profiles(username),
  thread_id      TEXT,
  created_at_ms  INTEGER NOT NULL
);

CREATE INDEX message_authors_thread_id_idx
  ON message_authors(thread_id);
```

`message_id` 应作为消息归属的主键，而不是 `(thread_id, message_id)`：创建新会话时，浏览器已经有 `clientUserMessageId`，但 Codex 还没有返回 thread id。这样可以先记录作者，随后有需要时再补充 `thread_id`。

消息归属写入使用 `INSERT OR IGNORE`：重试、重放或多客户端重复提交时，不能覆盖第一次记录的作者。若原始发送最终失败，留下的孤立记录不会被渲染，可后续按时间清理，不应因此阻塞发送。

## 5. 后端接口

在现有 Fastify 服务中增加同源接口，统一使用 JSON：

| 接口 | 用途 |
| --- | --- |
| `GET /__backend/profiles/:username` | 恢复或选择已有身份；不存在返回 404 |
| `POST /__backend/profiles/select` | username 不存在时创建，存在时返回原资料，不静默更新可选字段 |
| `PATCH /__backend/profiles/:username` | 修改 display_name/avatar_url，username 不可变 |
| `POST /__backend/message-authors/batch` | 根据一组 message id 返回作者映射，避免逐条请求 |

接口应限制请求体大小、批量 message id 数量和字段长度。资料接口虽然没有认证，也要做完整的服务端校验，不能只依赖前端。

建议新增：

- `src/server/identity-store.ts`：SQLite 初始化、profile CRUD、消息归属写入和批量查询。
- `src/server/identity-validation.ts`：纯函数校验和归一化。
- `src/server/message-attribution.ts`：从 Codex IPC 请求中提取 message id/thread id，避免把解析逻辑堆在 `main.ts`。
- `src/server/main.ts`：注册接口，并在 WebSocket IPC 转发点记录消息归属。

数据库异常或作者查询失败时应降级为“无作者信息”，不能影响历史消息加载和 Codex IPC。身份选择/创建失败则在弹窗中明确报错，并保持弹窗打开。

## 6. 发送链路中的作者绑定

### 6.1 浏览器桥接元数据

扩展 `src/browser/shim.ts` 中的 renderer-to-main IPC 消息，在 `ipc-renderer-invoke` 外层增加可选的当前 `username`。该字段是 codex-web 桥接元数据，不写入内部 `fetch.body`。

后端只在收到 `codex_desktop:message-from-view` 的 Codex fetch 消息时解析归属；完成记录后，仍将原始 channel 和 args 原样转发。这样 app-server 和模型看不到 username。

### 6.2 必须覆盖的消息路径

解析器至少覆盖下列 URL/字段，并对无法识别或 JSON 损坏的请求安全跳过：

| 场景 | Codex URL | message id | thread id |
| --- | --- | --- | --- |
| 已有会话发消息 | `vscode://codex/start-turn-for-host` | `params.clientUserMessageId` | `conversationId` |
| 运行中追加指令 | `vscode://codex/steer-turn-for-host` | `restoreMessage.id` | `conversationId` |
| 创建新会话 | `vscode://codex/start-conversation` | `clientUserMessageId` | 发送时可能为空 |
| pending/worktree 新会话 | 最终触发的 start-conversation 请求 | `startConversationParamsInput.clientUserMessageId` 或实际生成请求中的等价字段 | 发送时可能为空 |

实现时先用针对当前上游版本的 fixture 固定真实 payload，再写提取逻辑；不要只根据字段名猜测。没有当前身份、没有 message id 或不是用户发送请求时，不写归属记录。

## 7. 浏览器身份模块

新增：

- `src/browser/identity.ts`
  - 恢复 localStorage 中的 username。
  - 向后端选择/创建/编辑 profile。
  - 提供当前 profile、当前 username 和订阅能力。
  - 提供 `openProfileDialog()`、`switchProfile()`。
- `src/browser/identity-dialog.tsx`
  - 复用 `workspace-root-dialog.tsx` 的 React root、遮罩层、焦点管理和现有设计 token。
  - 支持“选择/创建”和“编辑资料”两种模式。
  - 首次进入时不可关闭；编辑模式可以取消。
- `src/browser/shim.ts`
  - 在 `__ELECTRON_SHIM__.services` 中暴露 identity 和 messageAuthors 服务。
  - 给作者查询增加内存缓存、请求合并和批量加载，避免渲染大量历史消息时产生 N+1 请求。

WebView 中还需要一个稳定的“编辑资料/切换用户”入口。优先在现有账户或设置菜单旁增加一项，通过 shim 调用 `identity.openProfileDialog()`；这部分和消息气泡修改一起做成小范围版本补丁。

## 8. WebView 消息渲染补丁

Codex WebView 是从上游 Electron 包解出的构建产物，不能把修改直接散落在生成文件中。新增一个独立补丁，例如 `patches/webview-message-author.patch`，并在 `scripts/prepare_asar` 的既有补丁流程中应用。

补丁完成三件事：

1. 在上游消息转换为 `user-message` display item 时保留稳定的 `messageId`：
   - 普通用户消息使用 `userMessage.id`。
   - steering 消息使用 `steeringUserMessage.restoreMessage.id`。
   - 新会话首条消息使用 `clientUserMessageId` 对应的稳定 id。
2. 将 `messageId` 从 display item 逐层传给用户消息气泡组件。
3. 在气泡上方增加轻量的作者组件：调用 shim 的 messageAuthors 服务；只有查询到 profile 时才渲染作者信息。

补丁应尽量少改生成 bundle 的上下文，避免上游 Codex App 升级后产生大面积冲突。`prepare_asar` 需要在找不到目标代码或补丁应用失败时直接失败，不能静默产出缺少署名功能的包。

作者查询采用“缓存 + 微任务/短延迟批处理”：同一轮渲染收集 message ids，一次调用 batch API；组件卸载后不更新状态。profile 修改成功后清理对应作者缓存并通知已挂载组件刷新，使历史消息立即显示新资料。

## 9. 分阶段实施步骤

### 阶段 1：身份领域模型与 SQLite 持久化

- 增加 SQLite 数据目录配置、建表和迁移入口。
- 实现 username/display_name/avatar_url 的归一化和服务端校验。
- 实现 profile 选择/创建、编辑、消息归属幂等写入和批量查询。
- 在 Fastify 中注册 profile 和 message-author 接口。
- 如果项目尚无测试框架，引入 Vitest；纯后端测试使用临时数据库。

单元测试至少覆盖：

- username 大小写不敏感唯一、非法格式和边界长度。
- 空的可选字段保存为 `null`，avatar 只允许 HTTP/HTTPS。
- 选择已有用户不覆盖资料，编辑不能修改 username。
- 同一 message id 重复写入不更换作者。
- 批量查询忽略未知 id，数据库重开后数据仍存在。

### 阶段 2：首次身份选择与资料管理 UI

- 实现 identity controller、localStorage 恢复和 profile 弹窗。
- 首次访问没有有效 identity 时阻止关闭弹窗。
- 实现选择已有用户名、创建新用户名、编辑资料和切换用户。
- 在 shim 服务中提供当前身份，让后续 IPC 发送链路读取。

组件/逻辑测试至少覆盖：

- username 必填、规范化和错误提示。
- display_name/avatar_url 留空时提交 `null`。
- 已有 profile 被正确载入且不会被选择动作覆盖。
- localStorage 指向已删除用户时重新进入选择流程。
- 首次弹窗不能跳过，编辑弹窗可以取消。

### 阶段 3：发送消息时记录归属

- 扩展 renderer-to-main 桥接消息，附带当前 username。
- 实现独立 payload 解析器，并在服务端转发点调用。
- 覆盖已有会话、steer、新会话及 pending/worktree 新会话路径。
- 归属写入失败只记录日志，原始 Codex 请求继续转发；桥接元数据不得进入 app-server 请求体。

解析器测试至少覆盖：

- 四类真实 payload fixture 能提取正确 message/thread id。
- 缺少身份、缺少 id、非目标 URL、错误 JSON 均安全跳过。
- 重试不会覆盖第一次作者。
- 两个浏览器发送不同消息时分别绑定各自身份。

### 阶段 4：历史消息作者展示与用户入口

- 修改 WebView display item，保留并传递 messageId。
- 增加作者查询服务、批量缓存和作者 UI。
- 增加编辑资料/切换用户菜单入口。
- 将补丁接入 `prepare_asar`，并为当前上游 bundle 固定补丁应用检查。

测试至少覆盖：

- 有作者时按规则展示 display_name、username、avatar。
- 缺少可选字段时不渲染对应元素，头像加载失败后移除。
- 未知 message id、作者 API 失败时 DOM 和原 Codex 气泡保持一致。
- 同一个 message id 多次渲染只触发一次缓存查询。
- profile 编辑后已渲染的历史消息得到刷新。
- 普通消息、steering 消息和首条消息都能把正确 id 传给气泡。

### 阶段 5：集成验证、文档和上线

- 执行 `npm run build:server`、`npm run build:browser` 以及完整的 asar 准备/构建流程。
- 在两个独立浏览器或隐身窗口中分别选择两个用户，连接同一后端、同一工作目录和同一会话进行联调。
- 更新 README：配置项、数据目录、备份方法、可信用户前提，以及“署名不等于认证”的安全说明。
- 上游 Codex App 版本升级时，把 WebView 补丁应用和以下冒烟测试作为发布门禁。

## 10. 端到端验收清单

- [ ] 首次访问必须成功选择或创建 username 后才能发送消息。
- [ ] `Alice` 与 `alice` 不会创建两个 profile。
- [ ] 两个浏览器分别发送普通消息后，双方都能看到正确作者。
- [ ] 新会话首条消息、已有会话消息和 steer 消息都有正确作者。
- [ ] 刷新页面、重启 codex-web 后，身份资料和消息归属仍存在。
- [ ] 历史消息和无归属消息保持 Codex App 原样展示。
- [ ] display_name 未填时不留空占位，avatar_url 未填或加载失败时不展示头像。
- [ ] 编辑 display_name/avatar_url 后，已有历史消息显示新资料。
- [ ] 切换用户只影响后续发送，不能改写过去消息的作者。
- [ ] 作者数据库/API 故障不会阻断历史消息渲染或原始 Codex IPC。
- [ ] username 和 profile 数据不会进入 prompt、消息正文或 app-server 请求体。
- [ ] WebView 补丁、单元测试和构建在当前锁定的 Codex App 版本上全部通过。

## 11. 明确不做

- 不接入 JWT、SSO、OAuth，也不解决跨域身份服务。
- 不验证某人是否真的拥有某个 username，不防止可信网络内冒用身份。
- 不做按用户的工作目录、会话、文件或命令权限隔离。
- 不给旧消息猜测或补录作者。
- 不修改 Codex app-server 的协议和持久化格式。

## 12. 风险与后续演进

- **身份冒用**：这是手工署名的固有限制。若使用范围离开可信团队，应优先增加反向代理认证/SSO，并由服务端从可信认证结果决定 username。
- **共享后端权限**：所有用户仍以同一个开发机 OS 用户权限运行 Codex；消息署名不会降低文件、命令或会话共享风险。
- **上游补丁漂移**：Codex App 升级可能改变生成 bundle 中的 display item 和气泡组件，需要以补丁失败作为升级阻断信号。
- **非人工用户消息**：hook、恢复流程或上游生成的用户形态消息可能没有本地发送记录，应按设计保持原样。
- **旁路数据库备份**：会话数据与作者数据库分开存储；迁移开发机时需要同时备份 `codex-web.sqlite`，否则只丢失署名，不影响 Codex 历史本身。
- **未来认证兼容**：保留 profile/message_authors 两层模型。以后接入 SSO 时，可以把 profile 的创建和当前 username 来源替换为可信身份声明，而无需改变历史消息的 message-id 关联方式。
