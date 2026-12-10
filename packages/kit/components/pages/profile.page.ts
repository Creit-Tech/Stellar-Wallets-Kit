import type { VNode } from "preact";
import { html } from "htm/preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { tw } from "../twind.js";
import { Button, ButtonMode, ButtonSize } from "../shared/button.js";
import { Avatar, AvatarSize } from "../shared/avatar.js";
import { useKitUi } from "../session-context.js";

export function ProfilePage(): VNode {
  const ui = useKitUi();
  const { activeAddress, activeModule, modalTitle } = ui.signals;
  const [showCopiedText, setShowCopiedText] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  const timer = useRef<ReturnType<typeof globalThis.setTimeout> | undefined>(undefined);

  useEffect(() => {
    modalTitle.value = "";
    return () => {
      if (timer.current !== undefined) globalThis.clearTimeout(timer.current);
    };
  }, [ui, modalTitle]);

  const copyToClipboard = async (): Promise<void> => {
    const address = activeAddress.value;
    if (!address) {
      setCopyError("There is no connected address to copy.");
      return;
    }
    try {
      setCopyError(undefined);
      await navigator.clipboard.writeText(address);
      setShowCopiedText(true);
      if (timer.current !== undefined) globalThis.clearTimeout(timer.current);
      timer.current = globalThis.setTimeout(() => setShowCopiedText(false), 2500);
    } catch (error) {
      setCopyError(error instanceof Error ? error.message : "Unable to copy the address.");
    }
  };

  return html`
    <section class="${tw("w-full flex flex-col items-center px-4 pb-6 pt-2")}">
      <div class="${tw("mb-4 flex justify-center")}">
        <${Avatar}
          alt="${activeModule.value?.productName ?? "Wallet"} icon"
          image="${activeModule.value?.productIcon ?? ""}"
          size="${AvatarSize.xl}"
        />
      </div>
      <div class="${tw("mb-3 flex w-full items-center justify-center")}">
        <h1 class="${tw("break-all text-center font-mono text-base leading-6 font-medium text-foreground-strong")}">
          ${activeAddress.value && `${activeAddress.value.slice(0, 6)}....${activeAddress.value.slice(-6)}`}
        </h1>
      </div>
      ${
        copyError
          ? html`<p role="alert" class="${tw("mb-3 text-center text-sm leading-5 text-danger")}">${copyError}</p>`
          : ""
      }
      <div class="${tw("flex w-full flex-col items-stretch justify-center gap-2")}">
        <${Button}
          mode="${ButtonMode.secondary}"
          onClick="${() => void copyToClipboard()}"
          size="${ButtonSize.md}"
          ariaLabel="Copy wallet address"
          classes="${tw("w-full")}"
        >
          ${
            showCopiedText
              ? html`<span role="status" class="${tw("text-success")}">Address copied!</span>`
              : "Copy address"
          }
          <svg
            aria-hidden="true"
            class="${tw("h-4 w-4")}"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M6.9998 6V3C6.9998 2.44772 7.44752 2 7.9998 2H19.9998C20.5521 2 20.9998 2.44772 20.9998 3V17C20.9998 17.5523 20.5521 18 19.9998 18H16.9998V20.9991C16.9998 21.5519 16.5499 22 15.993 22H4.00666C3.45059 22 3 21.5554 3 20.9991L3.0026 7.00087C3.0027 6.44811 3.45264 6 4.00942 6H6.9998ZM5.00242 8L5.00019 20H14.9998V8H5.00242ZM8.9998 6H16.9998V16H18.9998V4H8.9998V6Z"
            ></path>
          </svg>
        <//>
        <${Button}
          mode="${ButtonMode.destructive}"
          onClick="${() => void ui.kit.disconnect()}"
          size="${ButtonSize.md}"
          ariaLabel="Disconnect wallet"
          classes="${tw("w-full")}"
        >
          Disconnect
          <svg
            aria-hidden="true"
            class="${tw("h-4 w-4")}"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M5 11H13V13H5V16L0 12L5 8V11ZM3.99927 18H6.70835C8.11862 19.2447 9.97111 20 12 20C16.4183 20 20 16.4183 20 12C20 7.58172 16.4183 4 12 4C9.97111 4 8.11862 4.75527 6.70835 6H3.99927C5.82368 3.57111 8.72836 2 12 2C17.5228 2 22 6.47715 22 12C22 17.5228 17.5228 22 12 22C8.72836 22 5.82368 20.4289 3.99927 18Z"
            ></path>
          </svg>
        <//>
      </div>
    </section>
  `;
}
