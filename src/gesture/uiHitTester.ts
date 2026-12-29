/**
 * Spatial DOM Hit-Testing & Synthetic UI Interaction Controller.
 * Allows pinching outside the canvas to click buttons, swatches, toggles, and scrub range sliders,
 * while strictly verifying unobscured canvas bounds for drawing.
 */
export class SpatialUiHitTester {
  private hoveredEl: HTMLElement | null = null;
  private activeRangeInput: HTMLInputElement | null = null;

  /**
   * Returns true ONLY if (screenX, screenY) lands directly on the artboard <canvas> element
   * and is not occluded by any toolbar, panel, PiP monitor, or modal.
   */
  isPointStrictlyInsideCanvas(
    screenX: number,
    screenY: number,
    canvasEl: HTMLCanvasElement | null
  ): boolean {
    if (!canvasEl) return false;
    const rect = canvasEl.getBoundingClientRect();
    if (
      screenX < rect.left ||
      screenX > rect.right ||
      screenY < rect.top ||
      screenY > rect.bottom
    ) {
      return false;
    }

    const topElement = document.elementFromPoint(screenX, screenY);
    if (!topElement) return false;
    return topElement === canvasEl || canvasEl.contains(topElement);
  }

  private findInteractiveAncestor(el: Element | null): HTMLElement | null {
    let curr: Element | null = el;
    while (curr && curr !== document.body) {
      if (curr instanceof HTMLElement) {
        const tag = curr.tagName;
        if (
          tag === 'BUTTON' ||
          tag === 'INPUT' ||
          tag === 'SELECT' ||
          tag === 'LABEL' ||
          tag === 'A' ||
          curr.dataset.spatialInteractive === 'true' ||
          curr.getAttribute('role') === 'button'
        ) {
          if (!curr.hasAttribute('disabled')) {
            return curr;
          }
        }
      }
      curr = curr.parentElement;
    }
    return null;
  }

  updateHover(screenX: number, screenY: number): void {
    const raw = document.elementFromPoint(screenX, screenY);
    const interactive = this.findInteractiveAncestor(raw);

    if (this.hoveredEl && this.hoveredEl !== interactive) {
      delete this.hoveredEl.dataset.gestureHover;
    }
    if (interactive) {
      interactive.dataset.gestureHover = 'true';
    }
    this.hoveredEl = interactive;
  }

  clearHover(): void {
    if (this.hoveredEl) {
      delete this.hoveredEl.dataset.gestureHover;
      this.hoveredEl = null;
    }
    this.activeRangeInput = null;
  }

  handlePinchStart(screenX: number, screenY: number): void {
    const raw = document.elementFromPoint(screenX, screenY);
    const interactive = this.findInteractiveAncestor(raw);
    if (!interactive) return;

    if (interactive instanceof HTMLInputElement && interactive.type === 'range') {
      this.activeRangeInput = interactive;
      this.scrubRangeInput(interactive, screenX);
      return;
    }

    if (interactive instanceof HTMLInputElement && interactive.type === 'color') {
      interactive.click();
      return;
    }

    interactive.click();
  }

  handlePinchMove(screenX: number, _screenY: number): void {
    if (this.activeRangeInput) {
      this.scrubRangeInput(this.activeRangeInput, screenX);
    }
  }

  handlePinchEnd(): void {
    this.activeRangeInput = null;
  }

  private scrubRangeInput(input: HTMLInputElement, screenX: number): void {
    const rect = input.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (screenX - rect.left) / rect.width));
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const step = Number(input.step || 1);
    const rawVal = min + ratio * (max - min);
    const stepped = Math.round((rawVal - min) / step) * step + min;
    const clamped = Math.max(min, Math.min(max, Number(stepped.toFixed(4))));

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set;
    if (nativeInputValueSetter) {
      nativeInputValueSetter.call(input, String(clamped));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
}
