"use client";

import { useEffect } from "react";

const arrows = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
const fields = "input:not([type=hidden],[type=button],[type=submit],[type=reset],[type=file]),select,textarea,[contenteditable=true],[contenteditable=plaintext-only]";
const actions = "a[href],button,summary,[role=tab],[role=button],[role=link]";
const readOnlyTable = "[data-arrow-table]";
const tableTabStop = "[data-arrow-cell][tabindex='0']";
const unavailable = ":disabled,[readonly],[aria-disabled=true],[aria-hidden=true],[hidden],[inert]";

function available(element: HTMLElement) {
  const details = element.closest("details:not([open])");
  if (details && !details.querySelector(":scope > summary")?.contains(element)) return false;
  return !element.closest(unavailable) && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === "visible";
}

function placeFocus(element: HTMLElement) {
  element.setAttribute("data-arrow-focused", "");
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function usesNativeArrows(field: HTMLElement) {
  return field instanceof HTMLSelectElement ||
    field instanceof HTMLInputElement && ["number", "date", "time", "month", "week", "datetime-local", "range", "radio"].includes(field.type);
}

function caretOwnsArrow(field: HTMLElement, horizontal: boolean, backward: boolean) {
  if (field.isContentEditable) return true;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return false;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  if (start === null || end === null) return horizontal && field instanceof HTMLInputElement && field.type === "email" && !!field.value;
  if (start !== end) return true;
  if (horizontal || field instanceof HTMLTextAreaElement) {
    return backward ? start > 0 : end < field.value.length;
  }
  return false;
}

function column(cell: HTMLTableCellElement) {
  const siblings = Array.from(cell.parentElement?.children ?? []) as HTMLTableCellElement[];
  return siblings.slice(0, cell.cellIndex).reduce((sum, item) => sum + item.colSpan, 0);
}

function cellAt(row: HTMLTableRowElement, index: number) {
  return Array.from(row.cells).find(cell => index >= column(cell) && index < column(cell) + cell.colSpan);
}

function tableDestination(cell: HTMLTableCellElement, field: HTMLElement, horizontal: boolean, step: number, readOnly: boolean) {
  const row = cell.parentElement as HTMLTableRowElement;
  const table = row.closest("table");
  if (!table) return;
  const rows = Array.from(table.tBodies).flatMap(body => Array.from(body.rows));
  const cellFields = (item: HTMLTableCellElement) =>
    Array.from(item.querySelectorAll<HTMLElement>(fields)).filter(control => control.closest("td,th") === item);
  const position = readOnly ? 0 : cellFields(cell).indexOf(field);

  if (horizontal && !readOnly) {
    const controls = cellFields(cell);
    const nearby = step === 1 ? controls.slice(position + 1) : controls.slice(0, position).reverse();
    const siblingField = nearby.find(available);
    if (siblingField) return siblingField;
  }
  const entries = horizontal ? Array.from(row.cells) : rows;
  let index = (horizontal ? cell.cellIndex : rows.indexOf(row)) + step;

  while (index >= 0 && index < entries.length) {
    const candidate = horizontal ? row.cells[index] : cellAt(rows[index], column(cell));
    if (candidate && available(candidate)) {
      if (readOnly) return candidate;
      const controls = cellFields(candidate);
      const target = horizontal ? (step === 1 ? controls : controls.reverse()).find(available) : controls[position];
      if (target && available(target)) return target;
    }
    index += step;
  }
}

function spatialDestination(active: HTMLElement, controls: HTMLElement[], horizontal: boolean, step: number) {
  const current = active.getBoundingClientRect();
  const centerX = (current.left + current.right) / 2;
  const centerY = (current.top + current.bottom) / 2;
  const candidates = controls.flatMap(control => {
    if (control === active || !available(control)) return [];
    const rect = control.getBoundingClientRect();
    const x = (rect.left + rect.right) / 2 - centerX;
    const y = (rect.top + rect.bottom) / 2 - centerY;
    const sameRow = Math.min(rect.bottom, current.bottom) - Math.max(rect.top, current.top) > 0;
    const distance = step * (horizontal ? x : y);
    if (sameRow !== horizontal || distance <= 1) return [];
    return [{ control, distance, offset: Math.abs(x), top: rect.top, bottom: rect.bottom }];
  }).sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  if (horizontal || !nearest) return nearest?.control;
  return candidates.filter(candidate => candidate.top < nearest.bottom && candidate.bottom > nearest.top)
    .sort((a, b) => a.offset - b.offset || a.distance - b.distance)[0]?.control;
}

function fieldGroup(field: HTMLElement) {
  return field.closest("form,[data-arrow-group],dialog,[role=dialog]") ?? field.closest("section,main");
}

function tabStop(table: HTMLTableElement) {
  return Array.from(table.querySelectorAll<HTMLTableCellElement>(tableTabStop)).find(cell => cell.closest("table") === table);
}

function prepareTable(table: HTMLTableElement) {
  const bodies = Array.from(table.tBodies);
  if (tabStop(table) || bodies.some(body => Array.from(body.querySelectorAll(fields)).some(field => field.closest("table") === table))) return;
  const first = bodies.flatMap(body => Array.from(body.rows).flatMap(row => Array.from(row.cells))).find(available);
  if (first) {
    table.setAttribute("data-arrow-table", "");
    markCell(first);
  }
}

function markCell(cell: HTMLTableCellElement) {
  const table = cell.closest("table");
  const previous = table && tabStop(table);
  if (previous && previous !== cell) previous.tabIndex = -1;
  cell.setAttribute("data-arrow-cell", "");
  cell.tabIndex = 0;
}

export function ArrowNavigation() {
  useEffect(() => {
    let nativeField: HTMLElement | null = null;
    let pickerField: HTMLSelectElement | null = null;
    let frame = 0;
    const pending = new Set<HTMLTableElement>();
    const queue = (node: Element) => {
      const parent = node.closest<HTMLTableElement>("table");
      if (parent) pending.add(parent);
      node.querySelectorAll("table").forEach(table => pending.add(table));
      if (!pending.size || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        pending.forEach(table => { if (table.isConnected) prepareTable(table); });
        pending.clear();
      });
    };
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.target instanceof Element) {
          const parent = record.target.closest<HTMLTableElement>("table");
          if (parent) queue(parent);
          else if (record.type === "attributes") queue(record.target);
        }
        record.addedNodes.forEach(node => { if (node instanceof Element) queue(node); });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    queue(document.body);

    function pointer(event: PointerEvent) {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("input,select") : null;
      if (target instanceof HTMLSelectElement) pickerField = target;
    }

    function click(event: MouseEvent) {
      if (!(event.target instanceof Element) || event.target.closest(actions) || window.getSelection()?.toString()) return;
      const cell = event.target.closest<HTMLTableCellElement>("tbody :is(td,th)");
      if (cell?.closest("table")?.matches(readOnlyTable) && available(cell)) {
        markCell(cell);
        cell.focus({ preventScroll: true });
      }
    }

    function blur(event: FocusEvent) {
      if (!(event.target instanceof HTMLElement)) return;
      event.target.removeAttribute("data-arrow-focused");
      if (event.target === nativeField) nativeField = null;
      if (event.target === pickerField) pickerField = null;
    }

    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !available(active)) return;
      const key = event.key;
      const field = active.matches(fields);
      const cell = active.closest<HTMLTableCellElement>("td,th");
      const readOnly = !!cell?.closest("table")?.matches(readOnlyTable) && !field;
      const arrow = arrows.includes(key);

      if (readOnly && cell && !event.altKey) {
        if (key === "Escape" && active !== cell) {
          event.preventDefault();
          placeFocus(cell);
          return;
        }
        if (key === "Enter" && active === cell) {
          const action = Array.from(cell.querySelectorAll<HTMLElement>(actions)).find(available);
          if (action) {
            event.preventDefault();
            placeFocus(action);
          }
          return;
        }
      }

      const native = field && usesNativeArrows(active);
      if (native && !event.altKey && key === "F2") {
        event.preventDefault();
        nativeField = nativeField === active ? null : active;
        return;
      }
      if (native && !event.altKey && key === "Escape" && (nativeField === active || pickerField === active)) {
        nativeField = null;
        pickerField = null;
        return;
      }
      if (active instanceof HTMLSelectElement && (key === " " || key === "F4" || key === "ArrowDown" && event.altKey)) {
        pickerField = active;
        return;
      }
      if (!arrow || !event.altKey && (nativeField === active || pickerField === active) ||
        active instanceof HTMLSelectElement && (active.multiple || active.size > 1)) return;

      const horizontal = key === "ArrowLeft" || key === "ArrowRight";
      const backward = key === "ArrowLeft" || key === "ArrowUp";
      const step = backward ? -1 : 1;
      if (!event.altKey && field && caretOwnsArrow(active, horizontal, backward)) return;
      const navigation = active.closest("nav,[role=tablist],[data-arrow-actions]") ??
        (active.hasAttribute("aria-pressed") ? active.parentElement : null);
      const group = field ? fieldGroup(active) : navigation;
      let destination: HTMLElement | undefined;
      if (cell && (field || readOnly) && cell.closest("tbody")) {
        destination = tableDestination(cell, active, horizontal, step, readOnly);
      } else if (group && (field || active.matches(actions))) {
        const selector = field ? fields : active.hasAttribute("aria-pressed") && !navigation?.matches("nav,[role=tablist],[data-arrow-actions]") ? "[aria-pressed]" : actions;
        const controls = Array.from(group.querySelectorAll<HTMLElement>(selector))
          .filter(control => !field || fieldGroup(control) === group);
        destination = spatialDestination(active, controls, horizontal, step);
      }
      if (!destination) return;
      event.preventDefault();
      if (readOnly && destination instanceof HTMLTableCellElement) markCell(destination);
      placeFocus(destination);
    }

    function change(event: Event) {
      if (event.target === pickerField) pickerField = null;
    }

    document.addEventListener("keydown", handle);
    document.addEventListener("change", change);
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("click", click);
    document.addEventListener("focusout", blur);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handle);
      document.removeEventListener("change", change);
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("click", click);
      document.removeEventListener("focusout", blur);
    };
  }, []);

  return <style>{`
    [data-arrow-focused]:focus, [data-arrow-cell]:focus-visible {
      outline: 2px solid #2675c5;
      outline-offset: -2px;
      scroll-margin-block: 3rem 1rem;
      scroll-margin-inline: .5rem;
    }
  `}</style>;
}
