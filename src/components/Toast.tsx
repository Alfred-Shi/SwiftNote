import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";
import { useEditorStore } from "../store/useEditorStore";
import type { ToastType } from "../types";

/** 根据消息类型返回对应图标 */
function getToastIcon(type: ToastType) {
  switch (type) {
    case "success":
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />;
    case "warning":
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />;
    case "error":
      return <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />;
    case "info":
    default:
      return <Info className="h-4 w-4 shrink-0 text-blue-500" />;
  }
}

/** 底部非阻塞提示组件 */
export function Toast() {
  const toasts = useEditorStore((state) => state.toasts);
  const removeToast = useEditorStore((state) => state.removeToast);

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-10 z-40 flex flex-col items-center gap-2 px-4">
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2 text-xs text-slate-800 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-100"
        >
          {getToastIcon(item.type)}
          <span className="leading-snug">{item.message}</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => removeToast(item.id)}
            className="ml-1 rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
