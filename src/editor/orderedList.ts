import {
  Annotation,
  ChangeSet,
  EditorSelection,
  EditorState,
  Transaction,
  type ChangeSpec,
  type Extension,
  type Text,
} from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { EditorView, keymap } from "@codemirror/view";

/** 有序列表行识别正则：前导缩进 + 数字层级编号（1. / 1.1. / 1.1.1.）+ 至少一个空白 */
const ORDERED_LIST_RE = /^([ \t]*)(\d+(?:\.\d+)*)\.[ \t]/;

/** 编号支持的最大层级深度 */
const MAX_LIST_LEVEL = 8;

/** 单行列表标记解析结果 */
interface ParsedListItem {
  /** 前导缩进原文 */
  indent: string;
  /** 缩进可视宽度（Tab 按当前 tabSize 折算） */
  indentWidth: number;
  /** 各层级编号数字，如 "1.2." 解析为 [1, 2] */
  numbers: number[];
  /** 标记总长度（缩进 + 编号 + 点 + 首个空白字符） */
  markerLength: number;
}

/** 解析一行文本是否为有序列表行，非列表行返回 null */
function parseListItem(text: string, tabSize: number): ParsedListItem | null {
  const m = ORDERED_LIST_RE.exec(text);
  if (!m) {
    return null;
  }
  let indentWidth = 0;
  for (const ch of m[1]) {
    indentWidth += ch === "\t" ? tabSize : 1;
  }
  return {
    indent: m[1],
    indentWidth,
    numbers: m[2].split(".").map(Number),
    markerLength: m[0].length,
  };
}

/** 判断一行文本是否为有序列表行（不关心缩进宽度） */
function isListLine(text: string): boolean {
  return ORDERED_LIST_RE.test(text);
}

/** 合并重叠或相邻的行号区间 */
function mergeLineRanges(
  ranges: Array<[number, number]>,
): Array<[number, number]> {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of sorted) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + 1) {
      last[1] = Math.max(last[1], e);
    } else {
      merged.push([s, e]);
    }
  }
  return merged;
}

/** 将行号区间扩展到所在连续列表组的边界，区间内无列表行时返回 null */
function expandToListGroup(
  doc: Text,
  startNo: number,
  endNo: number,
): [number, number] | null {
  let s = startNo;
  while (s > 1 && isListLine(doc.line(s - 1).text)) {
    s--;
  }
  let e = endNo;
  while (e < doc.lines && isListLine(doc.line(e + 1).text)) {
    e++;
  }
  for (let n = s; n <= e; n++) {
    if (isListLine(doc.line(n).text)) {
      return [s, e];
    }
  }
  return null;
}

/** 对单个列表组重排编号，将存在差异的行生成前缀替换追加到 specs */
function renumberGroup(
  doc: Text,
  groupStart: number,
  groupEnd: number,
  tabSize: number,
  specs: ChangeSpec[],
): void {
  const items: Array<{ line: { from: number; text: string }; item: ParsedListItem }> = [];
  for (let n = groupStart; n <= groupEnd; n++) {
    const line = doc.line(n);
    const item = parseListItem(line.text, tabSize);
    if (!item) {
      continue;
    }
    items.push({ line, item });
  }
  if (items.length === 0) {
    return;
  }
  // 单行组保护：仅当唯一列表行为顶层 "1." 时才规范化，避免误改 "2024. 标题" 等普通文本行
  if (items.length === 1) {
    const { numbers } = items[0].item;
    if (numbers.length !== 1 || numbers[0] !== 1) {
      return;
    }
  }

  const minIndent = Math.min(...items.map((it) => it.item.indentWidth));
  const counters: number[] = [];
  for (const { line, item } of items) {
    const level = Math.min(
      MAX_LIST_LEVEL,
      Math.max(0, Math.round((item.indentWidth - minIndent) / tabSize)),
    );
    if (counters.length <= level) {
      // 进入更深层级：跳级时中间层以 1 占位
      while (counters.length < level) {
        counters.push(1);
      }
      counters.push(1);
    } else {
      // 返回上层：截断更深层级计数并递增当前层
      counters.length = level + 1;
      counters[level]++;
    }
    const newMarker = `${item.indent}${counters.slice(0, level + 1).join(".")}. `;
    const oldMarker = line.text.slice(0, item.markerLength);
    if (oldMarker !== newMarker) {
      specs.push({
        from: line.from,
        to: line.from + item.markerLength,
        insert: newMarker,
      });
    }
  }
}

/** 依据本次事务的变更范围计算所有需要重排编号的前缀替换 */
function computeRenumberSpecs(
  doc: Text,
  changes: ChangeSet,
  tabSize: number,
): ChangeSpec[] {
  const specs: ChangeSpec[] = [];
  const touched: Array<[number, number]> = [];
  changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
    touched.push([doc.lineAt(fromB).number, doc.lineAt(toB).number]);
  });
  if (touched.length === 0) {
    return specs;
  }
  for (const [s, e] of mergeLineRanges(touched)) {
    const group = expandToListGroup(doc, s, e);
    if (!group) {
      continue;
    }
    renumberGroup(doc, group[0], group[1], tabSize, specs);
  }
  return specs;
}

/** 重编号补偿事务标记，防止补偿事务再次触发自身导致循环 */
const renumberAnnotation = Annotation.define<true>();

/** 回车键处理：列表行自动续号，空列表项回车退出列表（与 Word 行为一致） */
function handleEnterInList(view: EditorView): boolean {
  const { state } = view;
  const tabSize = state.facet(EditorState.tabSize);
  const specs: ChangeSpec[] = [];
  let handled = false;
  for (const range of state.selection.ranges) {
    if (!range.empty) {
      return false;
    }
    const line = state.doc.lineAt(range.head);
    const item = parseListItem(line.text, tabSize);
    if (!item) {
      continue;
    }
    const markerEnd = line.from + item.markerLength;
    // 光标位于编号标记内部时交给默认拆分行为
    if (range.head < markerEnd) {
      continue;
    }
    handled = true;
    if (line.text.slice(item.markerLength).trim().length === 0) {
      // 空列表项回车：移除标记并换行，退出列表
      specs.push({ from: line.from, to: markerEnd, insert: "" });
      specs.push({ from: range.head, insert: "\n" });
      continue;
    }
    const next = [...item.numbers];
    next[next.length - 1] += 1;
    specs.push({
      from: range.head,
      insert: `\n${item.indent}${next.join(".")}. `,
    });
  }
  if (!handled) {
    return false;
  }
  // 显式计算新光标：将各光标映射到变更之后，即新序号标记后的第一个可输入位置。
  // 若不显式指定 selection，CodeMirror 默认按 assoc=-1 映射，光标会留在插入点之前（序号开头侧）
  const changeSet = ChangeSet.of(specs, state.doc.length);
  const mappedHeads = state.selection.ranges.map((range) =>
    changeSet.mapPos(range.head, 1),
  );
  // 多光标映射后可能重叠或乱序，去重排序保证 selection 构造合法
  const uniqueSorted = [...new Set(mappedHeads)].sort((a, b) => a - b);
  const mainIndex = Math.max(
    0,
    uniqueSorted.indexOf(changeSet.mapPos(state.selection.main.head, 1)),
  );
  view.dispatch({
    changes: specs,
    selection: EditorSelection.create(
      uniqueSorted.map((pos) => EditorSelection.cursor(pos)),
      mainIndex,
    ),
    userEvent: "input",
    scrollIntoView: true,
  });
  return true;
}

/** 有序列表编辑扩展：回车续号 + 文档变更实时重排编号（缩进/增删/移动行均自动更新） */
export function orderedListExtension(): Extension {
  return [
    keymap.of([{ key: "Enter", run: handleEnterInList }]),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) {
        return;
      }
      // 重编号补偿事务引发的更新不再处理，防止自我循环
      if (
        update.transactions.some((tr) => tr.annotation(renumberAnnotation))
      ) {
        return;
      }
      const specs = computeRenumberSpecs(
        update.state.doc,
        update.changes,
        update.state.facet(EditorState.tabSize),
      );
      if (specs.length === 0) {
        return;
      }
      update.view.dispatch({
        changes: specs,
        // 补偿变更不进入撤销历史：撤销/重做用户操作后由本监听实时重算，避免撤销冲突
        annotations: [
          renumberAnnotation.of(true),
          Transaction.addToHistory.of(false),
        ],
      });
    }),
  ];
}

/** 工具栏入口：将选中文本块转换为有序列表，或在已全为列表时还原为普通文本 */
export function toggleOrderedList(view: EditorView): boolean {
  const { state } = view;
  const sel = state.selection.main;
  const tabSize = state.facet(EditorState.tabSize);
  const fromLine = state.doc.lineAt(sel.from).number;
  let toLine = state.doc.lineAt(sel.to).number;
  // 选区结尾恰好停在下一行行首时不把下一行纳入转换范围
  if (sel.to > sel.from && toLine > fromLine && state.doc.line(toLine).from === sel.to) {
    toLine--;
  }

  const lines: Array<{
    text: string;
    from: number;
    item: ParsedListItem | null;
  }> = [];
  let hasContent = false;
  let allListed = true;
  for (let n = fromLine; n <= toLine; n++) {
    const line = state.doc.line(n);
    if (line.text.trim().length === 0) {
      lines.push({ text: line.text, from: line.from, item: null });
      continue;
    }
    hasContent = true;
    const item = parseListItem(line.text, tabSize);
    if (!item) {
      allListed = false;
    }
    lines.push({ text: line.text, from: line.from, item });
  }
  if (!hasContent) {
    return true;
  }

  const specs: ChangeSpec[] = [];
  if (allListed) {
    // 已全部是列表行：移除编号标记，保留缩进
    for (const { from, item } of lines) {
      if (!item) {
        continue;
      }
      specs.push({
        from,
        to: from + item.markerLength,
        insert: item.indent,
      });
    }
  } else {
    // 存在非列表行：为所有非空行添加连续编号，保留原有缩进
    let counter = 0;
    for (const { text, from, item } of lines) {
      if (text.trim().length === 0) {
        continue;
      }
      counter += 1;
      const rawIndentLen = text.length - text.trimStart().length;
      const indent = item ? item.indent : text.slice(0, rawIndentLen);
      const oldPrefixLen = item ? item.markerLength : rawIndentLen;
      specs.push({
        from,
        to: from + oldPrefixLen,
        insert: `${indent}${counter}. `,
      });
    }
  }
  if (specs.length === 0) {
    return true;
  }
  view.dispatch({
    changes: specs,
    userEvent: "input",
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
  });
  return true;
}
