import { tw, reset } from "./twind.js";
import type { VNode } from "preact";
import { html } from "htm/preact";
import { useRef } from "preact/hooks";
import { Button, ButtonMode, ButtonShape, type ButtonSize } from "./shared/index.js";
import { useKitUi } from "./session-context.js";
import type { KitModalHandle } from "../sdk/session.js";

export type SwkButtonProps = {
  styles?: string;
  classes?: string;
  mode?: ButtonMode;
  shape?: ButtonShape;
  size?: ButtonSize;
  onClick?: () => void;
  /** Receives errors from a button-initiated modal (for example, no configured wallets). */
  onError?: (error: unknown) => void;
  /** @internal Lets framework mounts own modals opened by this button. */
  onOpenModal?: (handle: KitModalHandle<unknown>) => void;
  children?: any;
};

export function SwkButton(props: SwkButtonProps): VNode {
  const ui = useKitUi();
  const { activeAddress, activeModule, activeModules } = ui.signals;
  const pending = useRef(false);
  const content: string = activeAddress.value
    ? `${activeAddress.value.slice(0, 4)}....${activeAddress.value.slice(-6)}`
    : "Connect Wallet";

  const handleClick = async (): Promise<void> => {
    if (pending.current) return;
    pending.current = true;
    try {
      props.onClick?.();
      if (!activeModules.value.length) throw new Error(`The kit hasn't been initiated.`);
      const modal = !activeModule.value || !activeAddress.value ? ui.mountAuthModal() : ui.mountProfileModal();
      props.onOpenModal?.(modal as KitModalHandle<unknown>);
      await modal.promise;
    } finally {
      pending.current = false;
    }
  };

  const reportError = (error: unknown): void => {
    if (props.onError) {
      props.onError(error);
      return;
    }
    const message = typeof error === "object" && error && "message" in error ? String(error.message) : "";
    // User cancellation is a normal modal outcome, not an unhandled failure.
    if (/cancelled|closed the modal|replaced/i.test(message)) return;
    console.error(error);
  };

  return html`
    <div class="${tw(reset)} ${tw("inline-block")}">
      <${Button}
        styles=${props.styles}
        classes=${props.classes}
        mode=${props.mode || ButtonMode.primary}
        shape=${props.shape || ButtonShape.regular}
        size=${props.size}
        onClick=${() => void handleClick().catch(reportError)}
      >
        ${props.children ? props.children : content}
      <//>
    </div>
  `;
}
