import {
  EditorState,
  MapMode,
  RangeSet,
  StateEffect,
  StateField,
  Transaction,
  type ChangeSet,
  type Extension,
  type Range,
  type Text,
} from "@codemirror/state";
import { invertedEffects, isolateHistory } from "@codemirror/commands";
import {
  Decoration,
  EditorView,
  gutter,
  GutterMarker,
  type DecorationSet,
} from "@codemirror/view";
import { useEditorStore } from "../store/useEditorStore";
import type { MarkKind, SerializedRichMark } from "../types";

/** 标记操作效果参数 */
interface MarkEffectSpec {
  from: number;
  to: number;
  kind: MarkKind;
  /** kind 为 color 时的字体颜色值 */
  color?: string;
}

/** 在指定范围添加某类标记 */
const addMarkEffect = StateEffect.define<MarkEffectSpec>();
/** 清除指定范围内某类标记（选区外的部分自动截断保留） */
const clearMarkEffect = StateEffect.define<MarkEffectSpec>();
/** 撤销/重做时整体恢复的装饰快照效果 */
const setMarksEffect = StateEffect.define<DecorationSet>();

/** 生成对应种类的 mark decoration（样式以内联 style 表达，兼容明暗主题） */
function buildDeco(kind: MarkKind, color?: string): Decoration {
  const style =
    kind === "bold" ? "font-weight: 700" : `color: ${color ?? "inherit"}`;
  // 注意：kind/color 必须放在外层 spec，Decoration.mark 会将整个入参对象存为 deco.spec
  return Decoration.mark({
    attributes: { style },
    kind,
    color,
  });
}

/** 标记区间普通对象（RangeSet.of 支持的输入形式） */
interface StoredRange {
  from: number;
  to: number;
  value: Decoration;
}

/** 收集装饰集合中的全部标记区间 */
function collectRanges(set: DecorationSet): StoredRange[] {
  const out: StoredRange[] = [];
  const cursor = set.iter();
  while (cursor.value) {
    out.push({ from: cursor.from, to: cursor.to, value: cursor.value });
    cursor.next();
  }
  return out;
}

/** 按起始位置排序并重建装饰集合 */
function buildSet(ranges: StoredRange[]): DecorationSet {
  ranges.sort((a, b) => a.from - b.from || a.to - b.to);
  return RangeSet.of(ranges, true);
}

/** 根据序列化标记列表构建装饰集合，自动对越界范围进行安全钳制 */
function buildDecorationSetFromSerialized(
  marks: SerializedRichMark[],
  docLength: number,
): DecorationSet {
  if (!marks.length || docLength <= 0) {
    return RangeSet.empty;
  }
  const ranges: StoredRange[] = [];
  for (const item of marks) {
    if (item.kind !== "bold" && item.kind !== "color") {
      continue;
    }
    const from = Math.max(0, Math.min(Math.floor(item.from), docLength));
    const to = Math.max(0, Math.min(Math.floor(item.to), docLength));
    if (to <= from) {
      continue;
    }
    ranges.push({
      from,
      to,
      value: buildDeco(item.kind, item.color),
    });
  }
  return buildSet(ranges);
}

/** 文档变更后将标记区间映射到新文档位置，标记文本被删除殆尽时丢弃该标记 */
function mapDecorationRanges(
  set: DecorationSet,
  changes: ChangeSet,
): DecorationSet {
  const out: StoredRange[] = [];
  for (const range of collectRanges(set)) {
    const from = changes.mapPos(range.from, -1);
    const to = changes.mapPos(range.to, 1);
    if (to > from) {
      out.push({ from, to, value: range.value });
    }
  }
  return buildSet(out);
}

/** 清除目标范围内指定种类的标记，仅与范围部分重叠时截断保留剩余段 */
function removeKindInRange(
  set: DecorationSet,
  spec: MarkEffectSpec,
): DecorationSet {
  const out: StoredRange[] = [];
  for (const range of collectRanges(set)) {
    if (
      range.value.spec?.kind !== spec.kind ||
      range.to <= spec.from ||
      range.from >= spec.to
    ) {
      out.push(range);
      continue;
    }
    if (range.from < spec.from) {
      out.push({ from: range.from, to: spec.from, value: range.value });
    }
    if (range.to > spec.to) {
      out.push({ from: spec.to, to: range.to, value: range.value });
    }
  }
  return buildSet(out);
}

/** 在目标范围设置指定种类的标记：先清除旧标记再写入新标记（Word 覆盖语义） */
function addKindInRange(
  set: DecorationSet,
  spec: MarkEffectSpec,
): DecorationSet {
  const ranges = collectRanges(removeKindInRange(set, spec));
  ranges.push({
    from: spec.from,
    to: spec.to,
    value: buildDeco(spec.kind, spec.color),
  });
  return buildSet(ranges);
}

/** 富文本标记状态域：存储加粗与字体颜色装饰并随文档编辑自动映射 */
const richMarkField = StateField.define<DecorationSet>({
  create: () => RangeSet.empty,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setMarksEffect)) {
        return effect.value;
      }
    }

    let next = tr.docChanged ? mapDecorationRanges(value, tr.changes) : value;
    for (const effect of tr.effects) {
      if (effect.is(clearMarkEffect)) {
        next = removeKindInRange(next, effect.value);
      } else if (effect.is(addMarkEffect)) {
        next = addKindInRange(next, effect.value);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 左侧边栏重要行红点标记节点（复用单例以减少滚动渲染开销） */
class DotMarker extends GutterMarker {
  static readonly ACTIVE = new DotMarker(true);
  static readonly EMPTY = new DotMarker(false);

  constructor(readonly active: boolean) {
    super();
  }

  eq(other: GutterMarker): boolean {
    return other instanceof DotMarker && other.active === this.active;
  }

  toDOM(): Node {
    const el = document.createElement("span");
    el.className = this.active
      ? "cm-red-dot-slot cm-red-dot-active"
      : "cm-red-dot-slot";
    return el;
  }
}

/** 切换目标行红点状态效果（传入行内任意位置或行首偏移量） */
const toggleDotEffect = StateEffect.define<number>();
/** 撤销/重做时恢复红点标记快照效果 */
const setDotsEffect = StateEffect.define<RangeSet<DotMarker>>();

/** 由行首偏移量列表去重排序后构建红点集合 */
function buildDotSetFromPositions(positions: Iterable<number>): RangeSet<DotMarker> {
  const sorted = Array.from(new Set(positions)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return RangeSet.empty;
  }
  return RangeSet.of(
    sorted.map((pos) => DotMarker.ACTIVE.range(pos)),
    true,
  );
}

/** 根据持久化数组提取红点记录并归一化至对应行首位置 */
function buildDotSetFromSerialized(
  marks: SerializedRichMark[],
  doc: Text,
): RangeSet<DotMarker> {
  if (!marks.length) {
    return RangeSet.empty;
  }
  const positions: number[] = [];
  for (const item of marks) {
    if (item.kind !== "dot") {
      continue;
    }
    const clamped = Math.max(0, Math.min(Math.floor(item.from), doc.length));
    positions.push(doc.lineAt(clamped).from);
  }
  return buildDotSetFromPositions(positions);
}

/** 文档变更后映射红点至最新行首位置，被整段删空时丢弃 */
function mapDotPositions(
  set: RangeSet<DotMarker>,
  tr: Transaction,
): RangeSet<DotMarker> {
  if (set.size === 0) {
    return set;
  }
  if (tr.newDoc.length === 0 && tr.startState.doc.length > 0) {
    return RangeSet.empty;
  }
  const nextPositions: number[] = [];
  const cursor = set.iter();
  while (cursor.value) {
    const mapped = tr.changes.mapPos(cursor.from, 1, MapMode.TrackDel);
    if (mapped !== null) {
      const clamped = Math.max(0, Math.min(mapped, tr.newDoc.length));
      nextPositions.push(tr.newDoc.lineAt(clamped).from);
    }
    cursor.next();
  }
  return buildDotSetFromPositions(nextPositions);
}

/** 切换指定行红点状态：已有则移除，否则添加 */
function toggleDotAtLine(
  set: RangeSet<DotMarker>,
  lineFrom: number,
): RangeSet<DotMarker> {
  const nextPositions: number[] = [];
  let existed = false;
  const cursor = set.iter();
  while (cursor.value) {
    if (cursor.from === lineFrom) {
      existed = true;
    } else {
      nextPositions.push(cursor.from);
    }
    cursor.next();
  }
  if (!existed) {
    nextPositions.push(lineFrom);
  }
  return buildDotSetFromPositions(nextPositions);
}

/** 左侧行级重要红点状态域：独立存储红点位置并随文档编辑自动映射 */
const dotMarkField = StateField.define<RangeSet<DotMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setDotsEffect)) {
        return effect.value;
      }
    }

    let next = tr.docChanged ? mapDotPositions(value, tr) : value;
    for (const effect of tr.effects) {
      if (effect.is(toggleDotEffect)) {
        const clamped = Math.max(
          0,
          Math.min(effect.value, tr.newDoc.length),
        );
        const lineFrom = tr.newDoc.lineAt(clamped).from;
        next = toggleDotAtLine(next, lineFrom);
      }
    }
    return next;
  },
});

/** 将当前编辑器状态内的富文本与红点标记导出为可持久化数组 */
export function serializeRichMarks(state: EditorState): SerializedRichMark[] {
  const result: SerializedRichMark[] = [];

  const field = state.field(richMarkField, false);
  if (field && field.size > 0) {
    for (const range of collectRanges(field)) {
      const kind = range.value.spec?.kind;
      if (kind !== "bold" && kind !== "color") {
        continue;
      }
      const color =
        kind === "color" && typeof range.value.spec?.color === "string"
          ? range.value.spec.color
          : undefined;
      result.push({
        from: range.from,
        to: range.to,
        kind,
        ...(color ? { color } : {}),
      });
    }
  }

  const dotField = state.field(dotMarkField, false);
  if (dotField && dotField.size > 0) {
    const cursor = dotField.iter();
    while (cursor.value) {
      result.push({
        from: cursor.from,
        to: cursor.from,
        kind: "dot",
      });
      cursor.next();
    }
  }

  return result;
}

/** 判定事务前后富文本或红点标记状态是否发生了变化 */
export function hasRichMarksChanged(
  startState: EditorState,
  endState: EditorState,
): boolean {
  return (
    startState.field(richMarkField, false) !==
      endState.field(richMarkField, false) ||
    startState.field(dotMarkField, false) !==
      endState.field(dotMarkField, false)
  );
}

/** 判断主选区内是否已存在指定种类的标记 */
function selectionHasKind(state: EditorState, kind: MarkKind): boolean {
  const field = state.field(richMarkField, false);
  if (!field) {
    return false;
  }
  const sel = state.selection.main;
  let found = false;
  field.between(sel.from, sel.to, (_from, _to, deco) => {
    if (deco.spec?.kind === kind) {
      found = true;
    }
  });
  return found;
}

/** 判断光标所在位置是否处于某类标记内部（供工具栏按钮 active 态使用） */
export function isMarkActiveAtCursor(
  state: EditorState,
  kind: MarkKind,
): boolean {
  const field = state.field(richMarkField, false);
  if (!field) {
    return false;
  }
  const head = state.selection.main.head;
  let active = false;
  field.between(head, head, (_from, _to, deco) => {
    if (deco.spec?.kind === kind) {
      active = true;
    }
  });
  return active;
}

/** 派发标记效果并保证单次撤销完整回退 */
function dispatchMarkEffects(
  view: EditorView,
  effects: Array<StateEffect<MarkEffectSpec>>,
): void {
  view.dispatch({
    effects,
    // 显式保留当前选区：纯装饰事务也伴随选区提交，确保视图完整重绘、避免样式残留
    selection: view.state.selection,
    userEvent: "input",
    annotations: isolateHistory.of("full"),
    scrollIntoView: true,
  });
}

/** 为选中文本设置字体颜色，color 为 null 时清除颜色恢复默认 */
export function applyTextColor(view: EditorView, color: string | null): void {
  const sel = view.state.selection.main;
  if (sel.empty) {
    useEditorStore.getState().pushToast("warning", "请先选中要设置颜色的文本");
    return;
  }
  const effects: Array<StateEffect<MarkEffectSpec>> = [
    clearMarkEffect.of({ from: sel.from, to: sel.to, kind: "color" }),
  ];
  if (color) {
    effects.push(
      addMarkEffect.of({ from: sel.from, to: sel.to, kind: "color", color }),
    );
  }
  dispatchMarkEffects(view, effects);
}

/** 切换选中文本的加粗样式：已存在加粗标记时取消，否则添加 */
export function toggleBold(view: EditorView): boolean {
  const sel = view.state.selection.main;
  if (sel.empty) {
    useEditorStore.getState().pushToast("warning", "请先选中要加粗的文本");
    return true;
  }
  const effects: Array<StateEffect<MarkEffectSpec>> = [
    clearMarkEffect.of({ from: sel.from, to: sel.to, kind: "bold" }),
  ];
  if (!selectionHasKind(view.state, "bold")) {
    effects.push(addMarkEffect.of({ from: sel.from, to: sel.to, kind: "bold" }));
  }
  dispatchMarkEffects(view, effects);
  return true;
}

/**
 * 富文本标记扩展：注册标记状态域及撤销/重做逆向效果映射
 * @param initialMarks 打开已保存文件时用于初始化恢复的持久化标记列表
 */
export function richMarksExtension(
  initialMarks?: SerializedRichMark[],
): Extension {
  const fieldExt =
    initialMarks && initialMarks.length > 0
      ? richMarkField.init((state) =>
          buildDecorationSetFromSerialized(initialMarks, state.doc.length),
        )
      : richMarkField;

  const dotFieldExt =
    initialMarks && initialMarks.length > 0
      ? dotMarkField.init((state) =>
          buildDotSetFromSerialized(initialMarks, state.doc),
        )
      : dotMarkField;

  const historyExt = invertedEffects.of((tr) => {
    if (tr.annotation(Transaction.addToHistory) === false) {
      return [];
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const inverseEffects: Array<StateEffect<any>> = [];

    const before = tr.startState.field(richMarkField, false);
    const after = tr.state.field(richMarkField, false);
    if (before && after) {
      const hasMarkEffect = tr.effects.some(
        (e) =>
          e.is(addMarkEffect) ||
          e.is(clearMarkEffect) ||
          e.is(setMarksEffect),
      );
      if (
        hasMarkEffect ||
        (tr.docChanged && (before.size > 0 || after.size > 0))
      ) {
        inverseEffects.push(setMarksEffect.of(before));
      }
    }

    const beforeDots = tr.startState.field(dotMarkField, false);
    const afterDots = tr.state.field(dotMarkField, false);
    if (beforeDots && afterDots) {
      const hasDotEffect = tr.effects.some(
        (e) => e.is(toggleDotEffect) || e.is(setDotsEffect),
      );
      if (
        hasDotEffect ||
        (tr.docChanged && (beforeDots.size > 0 || afterDots.size > 0))
      ) {
        inverseEffects.push(setDotsEffect.of(beforeDots));
      }
    }

    return inverseEffects;
  });

  return [fieldExt, dotFieldExt, historyExt];
}

/** 左侧重要内容红点槽扩展：复用原有边栏宽度，点击行号右侧区域切换红点 */
export function redDotGutterExtension(): Extension {
  return gutter({
    class: "cm-red-dot-gutter",
    lineMarker(view, line) {
      const field = view.state.field(dotMarkField, false);
      if (field) {
        let active = false;
        field.between(line.from, line.from, () => {
          active = true;
        });
        if (active) {
          return DotMarker.ACTIVE;
        }
      }
      return DotMarker.EMPTY;
    },
    lineMarkerChange(update) {
      return (
        update.startState.field(dotMarkField, false) !==
        update.state.field(dotMarkField, false)
      );
    },
    initialSpacer: () => DotMarker.EMPTY,
    domEventHandlers: {
      mousedown(view, line, event) {
        if ((event as MouseEvent).button !== 0) {
          return false;
        }
        event.preventDefault();
        if (!view.hasFocus) {
          view.focus();
        }
        view.dispatch({
          effects: toggleDotEffect.of(line.from),
          selection: view.state.selection,
          userEvent: "input",
          annotations: isolateHistory.of("full"),
        });
        return true;
      },
    },
  });
}

/** 选区文字反白动态装饰：支持全部多选区，结合高权重 CSS 类强制覆盖自定义字体色 */
function selectionTextHighlight(view: EditorView): DecorationSet {
  const ranges: Array<Range<Decoration>> = [];
  const deco = Decoration.mark({ class: "cm-selection-text" });

  for (const range of view.state.selection.ranges) {
    if (!range.empty) {
      ranges.push(deco.range(range.from, range.to));
    }
  }

  return ranges.length > 0 ? Decoration.set(ranges, true) : Decoration.none;
}

/** 选区高亮扩展：注册选区文字反白装饰 */
export function selectionHighlightExtension(): Extension {
  return EditorView.decorations.of(selectionTextHighlight);
}

/** 光标行高亮动态装饰：任意选区非空时跳过行背景，避免半透明 activeLine 遮罩选区底色 */
function activeLineHighlight(view: EditorView): DecorationSet {
  if (view.state.selection.ranges.some((range) => !range.empty)) {
    return Decoration.none;
  }
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  return Decoration.set(
    [Decoration.line({ class: "cm-activeLineCustom" }).range(line.from)],
    true,
  );
}

/** 光标行高亮扩展：替代 highlightActiveLine，与选区样式互不干扰 */
export function activeLineHighlightExtension(): Extension {
  return EditorView.decorations.of(activeLineHighlight);
}
