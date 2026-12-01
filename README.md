# Vela Translate 凭据推送插件

把百度翻译 APPID 和密钥推送到手表上的 Vela Translate（包名 `com.kaoyu666.translate`）。

## 界面

1.0.1 起：页面只放状态文字和一个「填写凭据并推送」按钮；点按钮后用**系统原生
对话框**（`dialog.show-dialog`，`dialog-type: INPUT` + `dialog-style: SYSTEM`）
依次输入 APPID 和密钥，返回 `{clickedBtnId, inputResult}`。

## 1.0.0 闪退根因（2026-11-22，用户日志确认）

进插件页时 `onUiRender` → `new Element('div', null)` 抛
`"div" is not one of the cases of element-type`，随后 `abort()` → 宿主闪退。
原因：**WIT 枚举在生成的 JS 绑定里是大写**（`'DIV'`/`'P'`/`'BUTTON'`/`'CLICK'`/
`'INPUT'`/`'SYSTEM'`），模板 README 说的小写 `'div'` 是错的。
用 `componentize(..., {debug: {bindings: true, bindingsDir}})` 导出
`bindings.debug.js` 可直接查每个枚举的有效值；onEvent 的事件名是例外，
保持 kebab-case（`'interconnect-message'`、`'timer'`）。
另：ui-v3 文档没有给 INPUT 定义 placeholder/value/type prop，不要用
`.prop('placeholder'/'value'/'type', ...)` 猜；`render-to-text-card` 的 id
必须是已注册 TEXT 卡片的 id，只能在宿主传入 card-id 的 `on-card-render` 里调。
`child()` 返回的是被加进去的子元素而不是父元素，不能链式
`root.child(a).child(b)`（会把 b 嵌进 a 里，页面上只剩标题），必须逐个调
`root.child(...)`（1.0.1 的教训，截图只剩标题）。
**手表连接状态不能只在 onLoad 查**：onLoad 跑时手表可能还没连上（日志里多次
`connected device list return 0 items`，几秒后才收到
`device-action {"action":"connected","addr":...,"name":"Xiaomi Watch S3 eSIM"}`），
必须在 `onUiRender` 里每次重查，并在 `onEvent` 里处理 `device-action`
connected/disconnected 实时更新，否则页面一直显示未连接（1.0.2 的教训）。
**INPUT + SYSTEM 对话框未实现**：当前 AstroBox 版本对
`show-dialog(INPUT, SYSTEM)` 直接返回默认空结果
（宿主日志：`dialog::show_dialog receive an unimplemented combination,
type=DialogType::Input style=DialogStyle::System`），对话框根本不出现——
1.0.4 起改用 WEBSITE 样式。
**计时器回调的 payload 是 JSON**：`setTimeout(ms, 'ack-timeout')` 到期后，
`on_event` 收到的 payload 是 `{"kind":"timeout","payload":"ack-timeout","timerId":1}`，
不是当初传的裸字符串，直接比对会永远等不到超时（1.0.4 的教训）。
**不要把对话框结果整个 JSON 打日志**：`inputResult` 就是用户输的凭据，
`JSON.stringify` 会把它原样写进手机日志；只记按钮 id 和是否非空（1.0.5 起）。

## 通道

Interconnect。插件调 `send-qaic-message(device-addr, pkg-name, data)` 发 JSON：

```json
{"type":"baidu-credentials","appid":"...","key":"..."}
```

手表端（Vela Translate 1.0.9+，`system.interconnect`）`onmessage` 收到后存到
`@system.storage`（键 `baiduAppid` / `baiduKey`），翻译时从 storage 读，
不进源码、不进安装包。保存后手表回 `{"type":"credentials-ack","ok":true}`，
插件收到回执显示「已送达」。15 秒无回执则提示确认手表上应用已打开。

## 构建（关键点）

- 插件是 AstroBox API Level 4 JS 模板（`psys-world-v4`），WIT 在 `wit/`。
- 依赖是**官方** `@bytecodealliance/componentize-js@0.22.0`（npm registry，
  自带预编译的 `lib/starlingmonkey_embedding.wasm`）。
- 官方 0.22.0 的 splicer 在遇到 WIT `async func` 时会 panic，所以要换成
  AstroBox 打过补丁的分支 `AstralSightStudios/ComponentizeJS@astrobox/async-func-support`
  编出的 splicer：
  1. `git clone --branch astrobox/async-func-support https://github.com/AstralSightStudios/ComponentizeJS`
  2. 在该仓库里 `npm install`（装 jco 1.34），`cargo build --lib --release --target wasm32-wasip1`
     （需 Rust + `wasm32-wasip1` target）
  3. `jco new target/wasm32-wasip1/release/splicer_component.wasm -o obj/spidermonkey-embedding-splicer.wasm --wasi-reactor`
  4. `jco transpile -q --name spidermonkey-embedding-splicer obj/spidermonkey-embedding-splicer.wasm -o lib -- -O1`
  5. 把生成的 `lib/spidermonkey-embedding-splicer.js` **和**配套的
     `lib/spidermonkey-embedding-splicer.core.wasm`、`core2.wasm`、`.d.ts`
     一起覆盖到 `node_modules/@bytecodealliance/componentize-js/lib/`
     （只换 `.js` 会报 WASI 版本不匹配：JS 胶水提供 0.2.12，官方 core2.wasm 要 0.2.3；
     embedding wasm 仍用官方的）
- `scripts/build.mjs` 在调 componentize 之前用 `_setPreopens({ '/': '/' })`
  把宿主根目录预开进 splicer 的沙箱文件系统：新版 preview2-shim 默认不预开任何目录
  （旧版 0.17 会自动预开 `/`），不加这行会报 `reading file .../wit: No such file`。
  注意 `_setPreopens` 必须在 `componentize()` 之前调。
- 然后 `npm run build`（出 `dist/plugin.wasm`，约 15MB）→ `npm run package`（出 `.abp`）。
- 注意：不要在 `/tmp` 里编 Rust（tmpfs 只有 512M，会满）；用 `~/workspace`。
- git 依赖走 SSH 会被沙箱挡，`git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"` 可改走 HTTPS。

## 1.0.7（2026-12-02）

- 界面新增「获取 APPID 和密钥教程」按钮，点后用 dialog 接口的 `open-url`
  打开博客文章（https://kaoyu666.com/post/获取百度翻译api的appid和密钥教程）；
  若宿主未实现 open-url，退回用 ALERT 对话框显示链接，再不行写进状态栏。
  （open-url 的 JS 名按 WIT 命名规则取自 `open-url`，与已验证的
  `show-dialog`→`showDialog`、`send-qaic-message`→`sendQaicMessage` 同一映射；
  需在真机上点按钮确认宿主确实打开了链接。）
- 发送成功后状态文字由「已发送，请在手表设置页查看令牌状态」改为只显示「同步成功」。

## 1.0.6（2026-11-22）

删除回执功能：不再 `register-interconnect-recv`、不再等手表回 `credentials-ack`、
不再设 15 秒超时计时器。发送成功后直接显示「已发送，请在手表设置页查看令牌状态」。
manifest 权限去掉 `register_interconnect_recv`，只留 `device`/`interconnect`/`ui`。
（注：wasm 里仍能搜到 `register-interconnect-recv` 字样，那是 componentize-js 生成的
WIT 绑定样板，整个 `register` 接口都会嵌进去，不是插件代码在调用。）
