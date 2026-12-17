"use client";
import type { KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type TabItem = { id: string; label: string; danger?: boolean };

export const tabButtonId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const tabPanelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/** Underlined tab bar. The caller renders the active panel with `role="tabpanel"` and `tabPanelId`. */
export function Tabs({ label, prefix, items, active, onChange }: { label: string; prefix: string; items: TabItem[]; active: string; onChange: (id: string) => void }) {
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const target = event.key === "ArrowRight" ? (index === last ? 0 : index + 1) : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (target === null) return;
    event.preventDefault();
    onChange(items[target].id);
    document.getElementById(tabButtonId(prefix, items[target].id))?.focus();
  }
  return <div role="tablist" aria-label={label} className="-mb-px flex gap-1 overflow-x-auto border-b border-border">
    {items.map((item, index) => {
      const selected = item.id === active;
      return <button key={item.id} id={tabButtonId(prefix, item.id)} type="button" role="tab" aria-selected={selected} aria-controls={tabPanelId(prefix, item.id)} tabIndex={selected ? 0 : -1} onClick={() => onChange(item.id)} onKeyDown={(event) => onKeyDown(event, index)}
        className={cn("-mb-px flex-none whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[13.5px] transition-colors", selected ? (item.danger ? "border-danger text-danger" : "border-accent text-text") : cn("border-transparent hover:text-text", item.danger ? "text-danger/70" : "text-text-3"))}>{item.label}</button>;
    })}
  </div>;
}
