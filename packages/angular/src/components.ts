import type { OnDestroy, OnInit } from "@angular/core";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  PLATFORM_ID,
  ViewChild,
  inject,
} from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import type { SwkButtonProps } from "@stellar-wallets-kit/kit/components";
import type { KitModalHandle, KitMountHandle } from "@stellar-wallets-kit/kit/sdk";
import { KitService } from "./kit.service.js";

@Component({
  selector: "swk-connect-button",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host></div>`,
  styles: [":host { display: contents; }"],
})
export class KitConnectButtonComponent implements OnInit, OnDestroy {
  @Input() mode?: SwkButtonProps["mode"];
  @Input() shape?: SwkButtonProps["shape"];
  @Input() size?: SwkButtonProps["size"];
  @Input() classes?: string;
  @Input() styles?: string;

  private handle?: KitMountHandle;
  private kit = inject(KitService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  @ViewChild("host", { static: true })
  private host!: ElementRef<HTMLDivElement>;

  ngOnInit(): void {
    if (!this.browser) return;
    this.handle = this.kit.mountButton(this.host.nativeElement, {
      mode: this.mode,
      shape: this.shape,
      size: this.size,
      classes: this.classes,
      styles: this.styles,
    });
  }

  ngOnDestroy(): void {
    this.handle?.unmount();
    this.handle = undefined;
  }
}

@Component({
  selector: "swk-auth-modal-trigger",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ``,
})
export class KitAuthModalTriggerComponent implements OnInit {
  @Input() onResolved: (result: { address: string }) => void = () => {};
  @Input() onRejected: (error: unknown) => void = () => {};

  private destroyed = false;
  private handle?: KitModalHandle<{ address: string }>;
  private kit = inject(KitService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.handle?.unmount();
      this.handle = undefined;
    });
  }

  ngOnInit(): void {
    if (!this.browser) return;
    this.handle = this.kit.mountAuthModal();
    this.handle.promise.then(
      (result) => {
        if (!this.destroyed) this.onResolved(result);
      },
      (error) => {
        if (!this.destroyed) this.onRejected(error);
      },
    );
  }
}
