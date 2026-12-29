import type { DocumentState } from '../types/document';

export interface HistoryStack {
  past: DocumentState[];
  present: DocumentState;
  future: DocumentState[];
}

const MAX_HISTORY_STEPS = 60;

export function createHistoryStack(initial: DocumentState): HistoryStack {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function commitHistory(stack: HistoryStack, next: DocumentState): HistoryStack {
  if (stack.present === next) return stack;
  const nextPast = [...stack.past, stack.present];
  if (nextPast.length > MAX_HISTORY_STEPS) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: next,
    future: [],
  };
}

/** Updates transient metadata (like activeLayerId or selectedItemId) without polluting undo steps */
export function replacePresentWithoutHistory(
  stack: HistoryStack,
  next: DocumentState
): HistoryStack {
  return {
    ...stack,
    present: next,
  };
}

export function undoHistory(stack: HistoryStack): HistoryStack {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  if (!previous) return stack;
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoHistory(stack: HistoryStack): HistoryStack {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  if (!next) return stack;
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}
