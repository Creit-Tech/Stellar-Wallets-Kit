/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Nido deployment apex; defaults to the hosted testnet wallet. */
  readonly VITE_NIDO_BASE?: string;
  /** Soroban RPC used to simulate the sample call; defaults to the public testnet RPC. */
  readonly VITE_RPC_URL?: string;
}
