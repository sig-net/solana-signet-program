import type {
  PendingTransaction,
  ServerConfig,
  SignatureResponse,
} from '../../types';

/**
 * Context passed to the Solana bidirectional handlers.
 * Contains chain-agnostic dependencies and a signature sender abstraction.
 */
export interface BidirectionalHandlerContext {
  /**
   * Signature sender to the Solana program.
   * Implementations wrap the underlying RPC in the server's timeout guard.
   * Returns a transaction reference when the source chain provides one.
   */
  sendSignatures: (
    requestIds: Uint8Array[],
    signatures: SignatureResponse[],
    label: string
  ) => Promise<string | undefined>;

  /** Server configuration (MPC keys, network settings, etc.) */
  config: ServerConfig;
  pendingTransactions: Map<string, PendingTransaction>;

  /** Source chain, recorded on each pending transaction. */
  source: 'solana';
}
