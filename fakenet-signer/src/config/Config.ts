export const CONFIG = {
  // Key version 1 plain derivation, despite the "v2.0.0" in its text.
  EPSILON_DERIVATION_PREFIX: 'sig.network v2.0.0 epsilon derivation',
  // The Substrate handlers' comma scheme: the signet pallet derives
  // counterparty addresses with this exact prefix, so change it only together
  // with the pallet.
  EPSILON_DERIVATION_PREFIX_V1: 'sig.network v1.0.0 epsilon derivation',
  // Key version 2 derivation, as `{prefix}:2:{purpose}:{caip2}:{fields}`.
  DERIVATION_PREFIX: 'sig.network derivation',
  SOLANA_CAIP2_ID: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  SECP256K1_N:
    '0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141',
  POLL_INTERVAL_MS: 5000,
  TX_TIMEOUT_MS: 1200000,
  RPC_TIMEOUT_MS: 30_000,
  BITCOIN_DEFAULT_CONFIRMATIONS: 1,
} as const;
