# Envirlab — 环境虚拟仿真实验平台

基于 [Insight Maker](https://insightmaker.com) 二次开发的系统动力学建模与仿真平台，用于[南京大学](https://www.nju.edu.cn)环境虚拟仿真实验教学。

南京大学环境虚拟仿真实验平台隶属于南京大学环境学院，开发团队由南京大学环境学院[袁增伟教授课题组](http://www.njumce.com)组成，主要成员有 [ctfysh](https://github.com/ctfysh)、[不白](https://github.com/Nowhitestar) 等人。

---

## 项目说明

本项目是 Insight Maker 的离线定制版本，已完全移除 Drupal 后端依赖（`save.php`、节点管理、用户认证等），所有功能均在浏览器中运行，无需任何后端服务。核心功能包括：

- 系统动力学建模（Stock/Flow 图、Agent 建模）
- 仿真模拟与结果可视化
- 模型保存与加载（本地文件下载）
- **多格式导入/导出**：InsightMaker XML (`.evl`)、ModelJSON (`.json`)、XMILE (`.xmile`)
- 中文界面
- **MathJax 数学公式渲染**：文本框支持 LaTeX 数学公式（行内 `\(...\)` 与行间 `$$...$$`）

---

## 快速开始

项目为纯前端静态应用，无需构建步骤：

1. 在本地启动一个 HTTP 服务器：

   ```bash
   # Python 3
   python -m http.server 8080

   # 或 Node.js
   npx serve .
   ```
2. 浏览器访问 `http://localhost:8080`

> 注意：本版本已完全移除所有后端依赖，所有功能均可在离线环境下使用。

---

## 键盘快捷键

| 快捷键 | 操作 |
| ------ | ---- |
| `Ctrl+S` / `⌘S` | 保存模型 |
| `Ctrl+Alt+N` / `⌥⌘N` | 新建模型 |
| `Ctrl+Alt+O` / `⌥⌘O` | 加载模型 |
| `Ctrl+L` / `⌘L` | 时间设置 |
| `Ctrl+Enter` / `⌘Enter` | 运行模拟 |
| `Ctrl+Z` / `⌘Z` | 撤销 |
| `Ctrl+Y` / `⌘Y` | 重做 |
| `Ctrl+C` / `⌘C` | 复制 |
| `Ctrl+X` / `⌘X` | 剪切 |
| `Ctrl+V` / `⌘V` | 粘贴 |
| `Ctrl+F` / `⌘F` | 查找/替换 |

---



## 文件格式

平台支持三种模型文件格式，可在 **文件 → 导入/导出** 菜单中访问：

| 格式 | 扩展名 | 说明 |
| ---- | ------ | ---- |
| **InsightMaker XML** | `.evl` | 原生 mxGraph 编码格式，完整保留所有模型信息（含 UI 布局、显示配置等）。 |
| **ModelJSON** | `.json` | 轻量 JSON 格式，适合程序化处理与跨工具交换。可通过 `ModelJSON.js` 在 Node.js 中读写。 |
| **XMILE** | `.xmile` | OASIS XMILE v1.0 标准格式，用于与其他系统动力学工具（如 Stella、Vensim）交换模型。 |

### ModelJSON 格式

```json
{
  "format": "InsightMaker-ModelJSON",
  "version": 1,
  "setting": { "TimeStart": "0", "TimeLength": "100", "TimeStep": "1", ... },
  "elements": [
    { "type": "Stock", "id": "3", "name": "库存", "InitialValue": "0", "geometry": { "x": 200, "y": 200, "width": 100, "height": 40 } },
    { "type": "Flow",  "id": "4", "name": "流入", "value": "rate", "sourceId": "3", "targetId": "5", "geometry": { "sourcePoint": { "x": 300, "y": 220 }, "targetPoint": { "x": 400, "y": 220 } } },
    { "type": "Variable", "id": "5", "name": "变量", "value": "10", "geometry": { "x": 400, "y": 200, "width": 100, "height": 40 } }
  ]
}
```

示例文件位于 `examples/` 目录：
- `pflow_sim_story.evl` / `pflow_sim_story.json` — 畜禽养殖磷流模拟（故事版）
- `pflow_sim_slide.evl` / `pflow_sim_slide.json` — 畜禽养殖磷流模拟（幻灯片版）

### SIMULATION_PACKAGE 兼容导入（envirlab-skill）

除原生 ModelJSON 外，平台也接受 `envirlab-skill` 生成的 `SIMULATION_PACKAGE` JSON（`engine: "SIMULATION_PACKAGE"`，或省略 `engine`/`format`、使用大写元素类型如 `STOCK`、`VARIABLE`、`STATE`、`CONVERTER`、`FLOW`、`LINK`、`TRANSITION` 的模型，包括无 `simulation` 字段的 CLD JSON）。该格式经 `js/ModelJSONConverter.js` 归一化为内部 `InsightMaker-ModelJSON` 后，复用现有 XML 导入链路；浏览器端（`ModelImporter.js`、`FileManager.js`）与 Node.js（`ModelJSON.js` 的 `loadModelJSON`）均可读取，原有 `InsightMaker-ModelJSON` 的导入/导出行为保持不变。

主要映射：

- `simulation` → `Setting` 的时间与求解参数（`RK1`/其它默认 `RK4`、`time_units` 支持秒/分/时/天/周/月/年）；`name` → Setting 名称；`description` 与 `file_notes` 合并写入 `Note`。
- `engine_settings.globals` → `Macros`；`engine_settings.units` 逐项转换为 `名称<>倍率<>基准单位` 行写入 `Units`。
- `behavior` / `display` 映射为内部图元属性：初始值/数值/单位、非负约束、滑块范围（`interactive*`）、符号（`symbol`）、触发方式（`trigger`）；`Flow`/`Transition`/`Link` 的 `from`/`to` 按名称解析为 `sourceId`/`targetId`。
- `Converter` 支持 `input: "TIME"` 或 `input: "ELEMENT"`（后者要求存在从输入元素指向转换器的 `Link`），`data` 的二维表转换为 `x,y; x,y` 文本，`interpolation` 映射为 `Linear`/`None`。
- `visualizations` 映射为隐藏的 `Display` 图元：`TIME_SERIES` → `Time Series`，`TABLE` → `Tabular`，并保留图元顺序与名称。
- 缺少坐标时生成确定性回退布局：连接器（Flow/Link/Transition）不占用网格槽位，节点按类型分组排布（Stock → State → Converter → Variable → Display，组内保持文件顺序），首行置于 y=160 以留出工具栏与单端流自由端的空间；单端流的自由端锚定到关联 Stock（±120px，并钳制 y≥20 防止越出画布）。若提供 `display.coordinates`/`size` 或 `from_coordinates`/`to_coordinates` 则优先保留。

当前限制：`scenarios` 会序列化保存在 `Setting.ScenariosList`（并为未覆盖的交互图元补默认值），`Link` 的 `polarity` 会保存在 `Polarity` 属性中；envirlab 尚未原生执行情景或渲染因果关系极性，二者目前作为元数据保留。导入后的模型可通过「文件 → 保存 → InsightMaker.com JSON」反向导出为 `SIMULATION_PACKAGE`：`ModelJSONConverter.toSimulationPackage(modelJSON, name)` 逐字段逆转 `normalize()`，遇到不支持的图元类型会抛出 `ModelJSONError`。

### XMILE

XMILE 导入使用 xmldom（已内置于 `js/xmldom.js`）进行解析，输出为 InsightMaker XML 后再加载到画布。
转换逻辑位于 `js/XMILEImporter.js`，支持 `<stock>`、`<flow>`、`<aux>`、`<connector>`、`<sim_specs>` 等基本元素类型。

> `examples/` 目录下的 `.json` 文件由 `loadInsightMaker()` + `toModelJSON()` 自动生成，
> 可用 `importModelJSON()` 重新导入。

---

## 主要依赖

| 库         | 用途                                   |
| ---------- | -------------------------------------- |
| ExtJS 4    | UI 框架（工具栏、对话框、布局）        |
| mxGraph    | 绘图与图形编辑（流程图/Stock-Flow 图） |
| ACE Editor | 代码/公式编辑器                        |
| jQuery     | DOM 操作                               |
| Raphaël   | 矢量图形渲染                           |
| MathJax 3 | 数学公式渲染（LaTeX 行内/行间公式）    |

---

## 修改记录

### 2026-12-22

- **SIMULATION_PACKAGE 兼容导入**：新增 `js/ModelJSONConverter.js` 与 `tests/test_simulation_package.mjs`，自动识别并归一化 `envirlab-skill` 示例格式（含仅含大写元素的 CLD JSON），接入 `ModelJSON.js`、`ModelImporter.js`、`FileManager.js` 和 `index.html`，同时保持 `InsightMaker-ModelJSON` 原有行为。
- **无头仿真器补强**：`js/SimulationEngine/headless.js` 将 ModelJSON 图元标量属性完整映射为伪 mxCell 属性，并补全 `SolutionAlgorithm`/`Macros` 设置映射，使转换后的状态机、宏、单位及表格转换器示例可直接在 Node.js 中完成仿真验证。
- **反向导出与保存对话框**：`ModelJSONConverter.toSimulationPackage(modelJSON, name)` 逐字段逆转 `normalize()`；`FileManager.saveModel` 改为四按钮对话框（InsightMaker.com JSON / EVL / 内部 JSON / 取消），并完成浏览器端完整往返验证（导入 → 导出 → 再导入，单元格数一致、零页面错误）。
- **多行宏导入修复**：`ModelImporter.js` 的 `esc()` 将 `\r`/`\n`/`\t` 转义为 `&#13;`/`&#10;`/`&#9;`，修复多行 `engine_settings.globals` 宏被 XML 属性值归一化折叠成一行、再被 `#` 注释规则整行吞掉，导致运行时「变量或函数不存在」的问题（多行 `Note` 拼接同样受益）。
- **导入布局优化**：回退布局跳过连接器、节点按类型分组（Stock 居首）、加大顶部留白，单端流自由端钳制在画布内；`headless.js` 的 `_createPseudoCell` 对只有 `sourcePoint` 而无 `x/y` 的连接器几何做 null-safe 处理。
- **仿真错误诊断**：`Modeler.js` 的 `checkErr` 改为将 `errOut.error` 传播到 `err.msg`（与其上方错误分支一致），回归测试断言传播一致性。
- **其他修复**：`ChartRenderer` 为 `legendPosition` 属性补 null 防护（属性缺失时不再报错）；`Functions.js` 的 `FindNearby` 距离比较先将参数 `toNum()` 转换，避免对象/单位不匹配导致比较失效（`tests/test_findnearby.js`）。
- **反向导出 LINK 泄漏修复**：`toSimulationPackage` 中 `var behavior` 因变量提升在迭代间不重置，无 `Polarity` 的 LINK 分支未重新赋值，导致其继承上一个图元（常为 Flow）的 `behavior` 对象并被追加 `units`，导出文件被 InsightMaker.com 判为「LINK 的 behavior 含非法属性 value/non_negative/units」。现 LINK 分支总是新建 `behavior` 对象且仅写 `polarity`，且不再为 LINK 追加 `units`；新增按类型 behavior 键白名单的回归测试（`tests/test_simulation_package.mjs`，45/45）。

### 2026-05-24

- **架构深化第一阶段**：`InsightEditor.js` 中 `main()` 函数拆分为 8 个独立模块（`initGlobals`、`initGraph`、`initGraphUI`、`initMenusAndToolbars`、`initEquationEditor`、`initConfigPanel`、`initUnfoldManager`、`startApp`），主函数缩减 574 行；`ChartRenderer.js` 从 `Results.js` 中拆分（约 1130 行 → 独立的图表渲染模块）；`API.js` 拆分为 19 个按职责划分的子模块（`header.js`、`dialogues.js`、`find.js`、`create.js` 等）；新增 `GraphConfig.js`、`CellIDManager.js`、`ChartUtils.js`、`ContextMenu.js`、`PropertyPanel.js`、`SharedMenuConfig.js`、`EditorBase.js` 等模块。
- **删除冗余文件**：内联 `TouchConfig.js`、`KeyboardShortcuts.js` 回 `InsightEditor.js`；合并 `HistogramUtils.js` 到 `Results.js`；删除重复的 `GraphHandlers.js`；**删除 `Utilities.js`（1251 行，其中 60+ 个函数与 8 个提取模块完全重复，4 个全局变量重复定义）**，更新 2 个示例页面加载提取模块。
- **减少耦合**：`RibbonPanel.js` 中 24 个直接 `mxConstants`/`graph.setCellStyles` 调用改为调用 `GraphStyle.js` 包装函数（`setCellShape`、`toggleFontBold`、`toggleFontItalic`、`toggleFontUnderline`、`setCellAlignment`）。

### 2026-05-21

- **深度汉化第二阶段**：翻译仿真引擎中约 149 处 `"MSG:"` 运行时错误字符串（涉及 `Functions.js`、`calc/functions.js`、`calc/formula.js`、`calc/rand.js`、`calc/units.js`、`Primitives.js`），使用 `getText()` 包裹确保 i18n 一致性；修复 `Primitives.js` 中因汉化导致的断言比较不一致。
- **补译硬编码英文界面文本**：汉化 `ConfigPanel.js`、`UnitsEditor.js`、`InsightEditor.js`、`API/API.js`、`FileManager.js` 中残留的英文按钮/标签/提示文本；汉化 `EquationEditor.js` 中的分组标题"References"→"参考资料"及"Example:"→"示例"，并通过自定义 grouper `sortFn` 将"参考资料"分组置于引用面板顶部。
- **修复 LSP 诊断超时**：全局安装 `typescript-language-server`，解决 `lsp_diagnostics` 返回 `-32001` MCP 超时问题。
- **更新 `.gitignore`**：添加 AI 代理相关文件（`.omo/`、`.opencode/`、`.cursor/`、`.vscode/`、`CLAUDE.md`、`GEMINI.md`、`AGENTS.md`）及 macOS 系统文件（`.DS_Store`、`Icon`、`._*` 等）。

### 2026-05-14

- **补译残留英文界面文本**：检查并汉化 9 个文件中残留的 21 处英文 UI 文本，覆盖按钮（保存/已保存）、面板标题（滑块/引用）、连接模式切换提示、错误提示及约束违例消息等。
- **修复拼写错误**：`ModelImporter.js` 中 `morel` → `model`，`Optimizer.js` 中 `Unknonw` → `Unknown`。

### 2026-05-10

- **文件操作快捷键**：新增「开始 → 文件」菜单的键盘快捷键，新建/加载/保存分别绑定 `Ctrl+Alt+N` / `Ctrl+Alt+O` / `Ctrl+S`（Mac 为 `⌥⌘N` / `⌥⌘O` / `⌘S`）。修复原有 `Ctrl+S` 未正确调用离线保存逻辑的问题。

### 2026-05-09

- **文本框 MathJax 数学公式支持**：Text 图元新增"使用数学公式"选项，勾选后标签支持 LaTeX 数学公式渲染（`$$...$$` 行间公式，`\(...\)` 行内公式）。使用 MathJax 3（tex-mml-chtml），仅对勾选的文本框进行渲染，不影响其他图元。
- **JSON 导入/导出**：新增 ModelJSON 格式的导入（`js/ModelImporter.js` / `importModelJSON`）与导出（`exportModelJSON`）功能。导出从 mxCodec XML 中提取单元格属性与几何数据；导入将 JSON 还原为 mxGraph XML 后解码到画布。
- **XMILE 导入/导出**：新增 `js/XMILEImporter.js`，实现 XMILE ↔ SimpleNode 树的双向转换，支持 OASIS XMILE v1.0 标准的 `<stock>`、`<flow>`、`<aux>`、`<connector>`、`<sim_specs>` 元素。
- **UI 菜单**：在导入菜单新增"JSON 文件..."，导出菜单新增"下载 JSON"；XMILE 导入按钮保留在导入菜单中。
- **示例文件**：将 `examples/` 中的 `.evl` 模型文件批量转换为 JSON 格式，便于程序化访问。
- **去重 UI 菜单**：注释掉"分享 → 导入 → 文件..."（与"开始 → 文件 → 加载"重复）和"分享 → 导出 → 下载"（与"开始 → 文件 → 保存"重复）。
- **新建重置**："开始 → 文件 → 新建"改为 `location.reload()`，确保所有设置和状态彻底重置。
- **JSON 导入/导出修复**：修正 `modelJSONToInsightMakerXML` 生成的 XML 结构（`<PrimitiveType>` 包裹 `<mxCell>` 而非反置），匹配 `.evl` 标准格式，JSON 导入/导出正常工作。

### 2026-05-08

- **移除虚假登录系统**：删除 `login/` 目录、登录图片、`logged_in` 变量及相关 Drupal 用户链接代码。当前版本无需登录即可使用。
- **移除后端服务依赖**：删除 `save.php` POST 调用，改为本地文件下载保存；移除所有 Drupal 节点管理链接（权限、删除、克隆、收藏）；移除文章发布功能（`StoryConverter.php`）；移除公开/私有/群组共享设置；移除 AddThis 分享按钮和嵌入代码生成。所有功能不再依赖外部后端服务。
- **界面全面中文化**：翻译所有 `getText()` 字符串及硬编码英文用户界面文本。
- **文档更新**：修复 URL 协议前缀，新增快速开始、依赖说明章节。

### 2018-08-29

- 更改主页默认界面

### 2018-08-28

1. 汉化
2. 文件保存和加载方式修改
3. 加载界面
4. 应用界面
5. 默认界面
6. 应用介绍

---

## 许可

本项目基于 Insight Maker 二次开发。

- 上游代码：Copyright 2010-2016 Scott Fortmann-Roe
- 见 [LICENSE.txt](./LICENSE.txt) 和 [Insight Maker Public License](https://InsightMaker.com/impl)
