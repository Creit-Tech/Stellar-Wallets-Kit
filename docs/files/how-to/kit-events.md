# Kit events

Listen for address/network updates, wallet selection, and disconnects. Every
registration returns an idempotent unsubscribe function; retain it and run it
when the consumer is destroyed.

```ts
import { KitEventType, StellarWalletsKit } from "@stellar-wallets-kit/kit";

const unsubscribeState = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
  console.log("Address updated:", event.payload.address);
});

const unsubscribeSelection = StellarWalletsKit.on(KitEventType.WALLET_SELECTED, (event) => {
  console.log("Selected wallet:", event.payload.id);
});

const unsubscribeDisconnect = StellarWalletsKit.on(KitEventType.DISCONNECT, () => {
  console.log("Disconnected");
});

// Later:
unsubscribeState();
unsubscribeSelection();
unsubscribeDisconnect();
```

Framework hooks/components manage their own event subscriptions; a directly
owned `Kit` uses the same `on()` API plus `subscribe(listener)` for full
snapshots. Event subscriptions do not dispose the kit's wallet resources by
themselves.

## Event types and payloads

```ts
export enum KitEventType {
  STATE_UPDATED = "STATE_UPDATE",
  WALLET_SELECTED = "WALLET_SELECTED",
  DISCONNECT = "DISCONNECT",
}

export type KitEventStateUpdated = {
  eventType: KitEventType.STATE_UPDATED;
  payload: {
    address: string | undefined;
    networkPassphrase: string;
  };
};

export type KitEventWalletSelected = {
  eventType: KitEventType.WALLET_SELECTED;
  payload: { id: string | undefined };
};

export type KitEventDisconnected = {
  eventType: KitEventType.DISCONNECT;
  payload: Record<PropertyKey, never>;
};

export type KitEvent = KitEventStateUpdated | KitEventWalletSelected | KitEventDisconnected;
```

An instance's events reflect only that instance. Use unique storage namespaces
for independently owned persistent kits and create fresh module objects for
each one.
