import { Component, inject } from "@angular/core";
import { KitConnectButtonComponent, KitService } from "@stellar-wallets-kit/angular";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [KitConnectButtonComponent],
  template: `
    <main>
      <h1>Stellar Wallets Kit - Angular example</h1>

      <div class="row">
        <swk-connect-button />
        <button (click)="authModal()">Connect wallet</button>
        <button (click)="profileModal()">Profile</button>
        <button (click)="disconnect()">Disconnect</button>
      </div>

      <p>Selected wallet: {{ service.wallet()?.productId ?? "none" }}</p>
      <p>
        Account:
        {{ service.address() ? short(service.address()!) : "none" }}
      </p>
    </main>
  `,
  styles: [
    `
      main {
        font-family: sans-serif;
        padding: 2rem;
        max-width: 640px;
        margin: 0 auto;
      }
      .row {
        display: flex;
        gap: 0.75rem;
        align-items: center;
        flex-wrap: wrap;
      }
      button {
        padding: 0.5rem 1rem;
        cursor: pointer;
      }
    `,
  ],
})
export class AppComponent {
  readonly service = inject(KitService);

  authModal(): void {
    this.service
      .authModal()
      .then((r) => console.log("Address fetched:", r.address))
      .catch(console.error);
  }

  profileModal(): void {
    void this.service.profileModal();
  }

  disconnect(): void {
    void this.service.disconnect();
  }

  short(address: string): string {
    return `${address.slice(0, 4)}…${address.slice(-6)}`;
  }
}
