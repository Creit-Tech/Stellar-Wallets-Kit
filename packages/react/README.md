# @stellar-wallets-kit/react

React adapter for Stellar Wallets Kit: a provider, hooks for kit state and
actions, and connect/profile button components.

React and React DOM are peer dependencies. The adapter reuses the same kit
instance as the rest of the application (either the default kit or one you
pass in); it never creates a hidden second global store.
