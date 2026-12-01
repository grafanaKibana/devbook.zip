import { el, makeLegend } from "../render"
import type { MountHandle, VisualFamilyId } from "../types"

export interface CellPaint {
  value: string | null
  key?: string
  state?: string
  label?: string
  ariaLabel?: string
  active?: boolean
  changed?: boolean
  head?: boolean
  tail?: boolean
  view?: boolean
}

export interface LegendItem {
  label: string
  mark?: string
  shape?: "dot" | "box" | "line"
  marker?: Node
  color?: string
  state?: string
  swatchClass?: string
}

export interface StructureShell {
  stage: HTMLElement
  controls: HTMLElement
  status: HTMLElement
  setCounter(value: string, suffix?: string): void
  input(ariaLabel: string, placeholder: string, maxLength?: number): HTMLInputElement
  select(
    ariaLabel: string,
    placeholder: string,
    options: readonly string[],
    selected?: string,
  ): HTMLSelectElement
  button(label: string, primary?: boolean): HTMLButtonElement
  listen(node: HTMLElement, type: string, listener: EventListener): void
  reducedMotion(): boolean
  legend(items: LegendItem[], ariaLabel: string): HTMLElement
  finish(): MountHandle
}

type FocusableControl = HTMLElement & { disabled?: boolean }

function controlLabel(control: HTMLElement) {
  return control.getAttribute("aria-label") || control.textContent || ""
}

function usefulControl(control: FocusableControl) {
  return (
    !control.disabled &&
    !control.hidden &&
    !control.closest('[hidden], [aria-hidden="true"]') &&
    control.getClientRects().length > 0
  )
}

function restoreOperationFocus(
  controls: HTMLElement,
  trigger: FocusableControl,
  label = controlLabel(trigger),
) {
  let cancelled = false
  let observer: MutationObserver | null = null
  const cleanup = () => {
    cancelled = true
    observer?.disconnect()
    observer = null
  }
  const restore = () => {
    if (cancelled) {
      cleanup()
      return true
    }
    const active = document.activeElement
    if (active && active !== document.body && active !== trigger) {
      cleanup()
      return true
    }
    const candidates = Array.from(
      controls.querySelectorAll<FocusableControl>("button, input, select, textarea, [tabindex]"),
    ).filter(usefulControl)
    const target =
      candidates.find((candidate) => candidate === trigger) ||
      candidates.find(
        (candidate) => candidate.tagName === trigger.tagName && controlLabel(candidate) === label,
      ) ||
      candidates[0]
    if (!target) return false
    target.focus()
    cleanup()
    return true
  }

  queueMicrotask(() => {
    if (restore()) return
    observer = new MutationObserver(restore)
    observer.observe(controls, {
      attributes: true,
      attributeFilter: ["aria-hidden", "disabled", "hidden"],
      childList: true,
      subtree: true,
    })
  })

  return cleanup
}

export function withOperationFocus(
  controls: HTMLElement,
  trigger: FocusableControl,
  event: Event,
  listener: EventListener,
) {
  const fromKeyboard =
    event.type === "keydown" || (event instanceof MouseEvent && event.detail === 0)
  const preserveFocus = fromKeyboard && document.activeElement === trigger
  const label = controlLabel(trigger)
  listener.call(trigger, event)
  if (
    !preserveFocus ||
    (document.activeElement === trigger && !trigger.disabled && trigger.isConnected)
  )
    return null
  return restoreOperationFocus(controls, trigger, label)
}

export function createStructureShell(
  root: HTMLElement,
  id: string,
  label: string,
  ariaLabel: string,
  family: VisualFamilyId = "contiguous-storage",
  stageClass = "steptrace__contiguous",
): StructureShell {
  root.classList.add("steptrace", "steptrace--structure")
  root.dataset.visualFamily = family
  root.dataset.structure = id
  root.setAttribute("role", "group")
  root.setAttribute("aria-label", ariaLabel)

  const media = matchMedia("(prefers-reduced-motion: reduce)")
  const applyMotion = () => root.classList.toggle("steptrace--reduced", media.matches)
  media.addEventListener("change", applyMotion)

  const head = el("div", "steptrace__head")
  const crumb = el("div", "steptrace__crumb")
  const kind = el("span")
  kind.textContent = "data structure"
  const separator = el("span", "steptrace__crumb-sep")
  separator.textContent = "›"
  const name = el("span", "steptrace__crumb-algo")
  name.textContent = label
  crumb.append(el("span", "steptrace__crumb-dot"), kind, separator, name)
  const counter = el("div", "steptrace__counter")
  head.append(crumb, counter)

  const body = el("div", "steptrace__body steptrace__structure-body")
  const stage = el("div", stageClass)
  body.append(stage)

  const controls = el("div", "steptrace__foot steptrace__structure-controls")
  const status = el("div", "steptrace__structure-status")
  status.setAttribute("role", "status")
  status.setAttribute("aria-live", "polite")
  status.setAttribute("aria-atomic", "true")

  const cleanups: Array<() => void> = []
  let cancelFocusRestore: (() => void) | null = null
  root.replaceChildren(head, body, controls)
  applyMotion()

  return {
    stage,
    controls,
    status,
    setCounter(value, suffix = "") {
      counter.innerHTML = `<b>${value}</b>${suffix}`
    },
    input(inputLabel, placeholder, maxLength = 12) {
      const input = el("input", "steptrace__structure-input") as HTMLInputElement
      input.type = "text"
      input.maxLength = maxLength
      input.placeholder = placeholder
      input.name = inputLabel
      input.setAttribute("aria-label", inputLabel)
      return input
    },
    select(selectLabel, placeholder, options, selected) {
      const select = el(
        "select",
        "steptrace__select steptrace__structure-select",
      ) as HTMLSelectElement
      select.name = selectLabel
      select.setAttribute("aria-label", selectLabel)
      const prompt = el("option") as HTMLOptionElement
      prompt.value = ""
      prompt.textContent = placeholder
      prompt.disabled = true
      select.append(prompt)
      for (const value of options) {
        const option = el("option") as HTMLOptionElement
        option.value = value
        option.textContent = value
        select.append(option)
      }
      select.value = selected ?? ""
      return select
    },
    button(buttonLabel, primary = false) {
      const button = el(
        "button",
        `steptrace__structure-action${primary ? " steptrace__structure-action--primary" : ""}`,
      ) as HTMLButtonElement
      button.type = "button"
      button.textContent = buttonLabel
      return button
    },
    listen(node, type, listener) {
      const operation =
        (type === "click" && node.tagName === "BUTTON") ||
        (type === "keydown" && node.tagName === "INPUT")
      const wrapped: EventListener = operation
        ? (event) => {
            const pending = withOperationFocus(controls, node, event, listener)
            if (pending) {
              cancelFocusRestore?.()
              cancelFocusRestore = pending
            }
          }
        : listener
      node.addEventListener(type, wrapped)
      cleanups.push(() => node.removeEventListener(type, wrapped))
    },
    reducedMotion() {
      return media.matches
    },
    legend(items, legendLabel) {
      const legend = makeLegend(items, legendLabel, "steptrace__structure-legend")
      body.append(legend)
      return legend
    },
    finish() {
      controls.append(status)
      return {
        destroy() {
          cancelFocusRestore?.()
          for (const cleanup of cleanups) cleanup()
          media.removeEventListener("change", applyMotion)
          root.replaceChildren()
          root.classList.remove("steptrace", "steptrace--structure", "steptrace--reduced")
          delete root.dataset.visualFamily
          delete root.dataset.structure
        },
      }
    },
  }
}

// Every interactive structure shares one timing: an element leaves over
// --_dur-move (~180ms) and a staged operation advances one step per
// STRUCTURE_STEP_MS, long enough for the previous move to settle.
export const STRUCTURE_EXIT_MS = 180
export const STRUCTURE_STEP_MS = 360

const pendingPaths = new WeakMap<Element, string>()

function writePath(path: Element, d: string) {
  path.setAttribute("d", d)
  ;(path as SVGElement).style.setProperty("d", `path("${d}")`)
}

// A new edge starts collapsed on its source end and grows to its target once it
// is visible, so an edge never appears already drawn at its destination. A kept
// edge transitions its path, so it follows its nodes.
export function setEdgePath(path: SVGElement, x1: number, y1: number, x2: number, y2: number) {
  const d = `M ${x1} ${y1} L ${x2} ${y2}`
  if (path.dataset.entering !== "1") {
    writePath(path, d)
    return
  }
  if (!pendingPaths.has(path)) writePath(path, `M ${x1} ${y1} L ${x1} ${y1}`)
  pendingPaths.set(path, d)
}

export function createPresence(reducedMotion: () => boolean) {
  const timers = new Set<ReturnType<typeof setTimeout>>()
  return {
    enter(element: HTMLElement | SVGElement) {
      if (reducedMotion()) return
      element.dataset.entering = "1"
      globalThis.requestAnimationFrame?.(() =>
        globalThis.requestAnimationFrame?.(() => {
          element.dataset.entering = "0"
          const d = pendingPaths.get(element)
          if (d == null) return
          pendingPaths.delete(element)
          writePath(element, d)
        }),
      )
    },
    exit(element: HTMLElement | SVGElement) {
      if (reducedMotion() || !element.isConnected) {
        element.remove()
        return
      }
      element.dataset.exiting = "1"
      element.setAttribute("aria-hidden", "true")
      const timer = setTimeout(() => {
        timers.delete(timer)
        element.remove()
      }, STRUCTURE_EXIT_MS)
      timers.add(timer)
    },
    destroy() {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    },
  }
}

// Replays a staged operation one scene per step. A new operation cancels the
// remaining steps, and reduced motion shows only the final scene.
export function createStepPlayer(reducedMotion: () => boolean) {
  let pending: ReturnType<typeof setTimeout> | null = null
  const stop = () => {
    if (pending) clearTimeout(pending)
    pending = null
  }
  return {
    play(steps: ReadonlyArray<() => void>) {
      stop()
      const shown = reducedMotion() ? steps.slice(-1) : steps
      const show = (index: number) => {
        shown[index]?.()
        pending =
          index + 1 < shown.length ? setTimeout(() => show(index + 1), STRUCTURE_STEP_MS) : null
      }
      show(0)
    },
    cancel: stop,
    destroy: stop,
  }
}

export function createItemMotion(scope: HTMLElement) {
  const reduced = () => Boolean(scope.closest(".steptrace--reduced"))
  const presence = createPresence(reduced)
  return {
    // A re-entering element must commit its hidden state before it fades back
    // in, which costs a forced layout. A fresh element has no earlier style to
    // transition from, so it skips that layout.
    enter(element: HTMLElement, fresh = false) {
      if (reduced()) return
      if (!fresh) {
        element.style.transition = "none"
        element.dataset.entering = "1"
        void element.offsetWidth
        element.style.transition = ""
      }
      presence.enter(element)
    },
    exit(element: HTMLElement, pin?: HTMLElement) {
      if (reduced() || !element.isConnected) {
        element.remove()
        return
      }
      if (pin) {
        const box = element.getBoundingClientRect()
        const frame = pin.getBoundingClientRect()
        Object.assign(element.style, {
          position: "absolute",
          left: `${box.left - frame.left - pin.clientLeft}px`,
          top: `${box.top - frame.top - pin.clientTop}px`,
          width: `${box.width}px`,
        })
      }
      presence.exit(element)
    },
    measure(elements: Iterable<HTMLElement>) {
      return new Map(
        Array.from(elements, (element) => [element, element.getBoundingClientRect()] as const),
      )
    },
    glide(before: ReadonlyMap<HTMLElement, DOMRect>) {
      if (reduced()) return
      const moved: HTMLElement[] = []
      for (const [element, from] of before) {
        if (!element.isConnected || element.dataset.exiting === "1" || !from.width) continue
        const to = element.getBoundingClientRect()
        const dx = from.left - to.left
        const dy = from.top - to.top
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
        element.style.transition = "none"
        element.style.transform = `translate(${dx}px, ${dy}px)`
        moved.push(element)
      }
      if (!moved.length) return
      void scope.offsetWidth
      for (const element of moved) {
        element.style.transition = ""
        element.style.transform = ""
      }
    },
  }
}

// A board whose values never travel between cells passes glide: false and skips
// the layout reads that FLIP motion needs.
export function createIndexedBoard(
  stage: HTMLElement,
  capacity: number,
  ariaLabel: string,
  { glide = true }: { glide?: boolean } = {},
) {
  const board = el("div", "steptrace__contiguous-array")
  board.setAttribute("role", "list")
  board.setAttribute("aria-label", ariaLabel)
  stage.append(board)
  const motion = createItemMotion(board)
  let glyphs = new Map<string, HTMLElement>()
  let pending: Map<HTMLElement, DOMRect> | null = null
  let cells: Array<{
    cell: HTMLElement
    index: HTMLElement
    label: HTMLElement
    value: HTMLElement
  }> = []

  function resize(nextCapacity: number) {
    if (glide) pending ??= motion.measure(glyphs.values())
    board.style.setProperty("--steptrace-capacity", String(nextCapacity))
    board.replaceChildren()
    cells = Array.from({ length: nextCapacity }, (_, index) => {
      const cell = el("div", "steptrace__contiguous-cell")
      cell.setAttribute("role", "listitem")
      const value = el("span", "steptrace__contiguous-value")
      const indexLabel = el("span", "steptrace__contiguous-index")
      const label = el("span", "steptrace__contiguous-label")
      label.setAttribute("data-motion-item", "")
      label.textContent = String(index)
      indexLabel.append(label)
      cell.append(value, indexLabel)
      board.append(cell)
      return { cell, index: indexLabel, label, value }
    })
  }

  function paint(states: readonly CellPaint[]) {
    const before = pending ?? (glide ? motion.measure(glyphs.values()) : new Map())
    pending = null
    if (states.length !== cells.length) resize(states.length)
    pending = null
    const next = new Map<string, HTMLElement>()
    states.forEach((state, index) => {
      const target = cells[index]
      let key =
        state.value == null ? `\u0000${index}` : (state.key ?? `${index}\u0000${state.value}`)
      if (next.has(key)) key = `${key}\u0000${index}`
      let glyph = glyphs.get(key)
      if (!glyph) {
        glyph = el("span", "steptrace__contiguous-glyph")
        glyph.setAttribute("data-motion-item", "")
        glyph.dataset.placeholder = state.value == null ? "1" : "0"
        target.value.append(glyph)
        motion.enter(glyph, true)
      } else if (glyph.parentElement !== target.value) target.value.append(glyph)
      glyph.textContent = state.value ?? "·"
      next.set(key, glyph)
      const label = state.label ?? String(index)
      if (target.label.textContent !== label) {
        const next = el("span", "steptrace__contiguous-label")
        next.setAttribute("data-motion-item", "")
        next.textContent = label
        target.index.append(next)
        motion.enter(next, true)
        motion.exit(target.label)
        target.label = next
      }
      target.cell.dataset.state = state.state ?? ""
      target.cell.dataset.empty = state.value == null ? "1" : "0"
      target.cell.dataset.active = state.active ? "1" : "0"
      target.cell.dataset.changed = state.changed ? "1" : "0"
      target.cell.dataset.head = state.head ? "1" : "0"
      target.cell.dataset.tail = state.tail ? "1" : "0"
      target.cell.dataset.view = state.view ? "1" : "0"
      target.cell.setAttribute(
        "aria-label",
        state.ariaLabel ||
          `slot ${index}, ${state.value == null ? "empty" : `value ${state.value}`}`,
      )
    })
    for (const [key, glyph] of glyphs) if (next.get(key) !== glyph) motion.exit(glyph)
    glyphs = next
    if (glide) motion.glide(before)
  }

  resize(capacity)
  pending = null
  return { element: board, paint, resize }
}

export function onEnter(shell: StructureShell, input: HTMLInputElement, action: () => void) {
  shell.listen(input, "keydown", ((event: KeyboardEvent) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    action()
  }) as EventListener)
}
