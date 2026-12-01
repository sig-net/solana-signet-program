/* eslint-disable @typescript-eslint/no-explicit-any -- Substrate SCALE codecs
   and pallet extrinsics are dynamically typed; this monitor decodes them at
   the boundary. */
import { ApiPromise, WsProvider, Keyring } from '@polkadot/api';
import { Vec } from '@polkadot/types';
import { EventRecord } from '@polkadot/types/interfaces';
import { u8aToHex } from '@polkadot/util';
import { waitReady } from '@polkadot/wasm-crypto';

export interface SubstrateSignatureRequest {
  sender: string;
  payload: Uint8Array;
  keyVersion: number;
  deposit: string;
  chainId: string;
  path: string;
  algo: string;
  dest: string;
  params: string;
}

export class SubstrateMonitor {
  private api: ApiPromise | null = null;
  private wsProvider: WsProvider;
  private keypair: any = null;
  private txQueue: Promise<any> = Promise.resolve(); // Transaction queue to prevent nonce conflicts

  constructor(private wsEndpoint: string = 'ws://localhost:9944') {
    this.wsProvider = new WsProvider(wsEndpoint);
  }

  /**
   * Queue a transaction to ensure sequential execution and prevent nonce conflicts.
   * Each transaction waits for the previous one to complete before starting.
   */
  private async queueTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const previousTx = this.txQueue;
    let resolve!: (value: T) => void;
    let reject!: (error: any) => void;

    const thisResult = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });

    this.txQueue = thisResult.catch(() => {}); // Don't let failures block the queue

    try {
      await previousTx; // Wait for previous transaction to complete
    } catch {
      // Previous transaction failed, but we can still proceed
    }

    try {
      const result = await fn();
      resolve(result);
      return result;
    } catch (error) {
      reject(error);
      throw error;
    }
  }

  async connect(): Promise<void> {
    // Wait for WASM crypto to be ready
    await waitReady();

    // Custom types for your pallet
    const types = {
      SerializationFormat: {
        _enum: ['Borsh', 'AbiJson'],
      },
      AffinePoint: {
        x: '[u8; 32]',
        y: '[u8; 32]',
      },
      Signature: {
        big_r: 'AffinePoint',
        s: '[u8; 32]',
        recovery_id: 'u8',
      },
      ErrorResponse: {
        request_id: '[u8; 32]',
        error_message: 'Vec<u8>',
      },
    };

    this.api = await ApiPromise.create({
      provider: this.wsProvider,
      types,
    });

    // Initialize keypair for signing transactions
    const keyring = new Keyring({ type: 'sr25519' });

    // Use environment variable or default to Alice for development
    const seed = process.env.SUBSTRATE_SIGNER_SEED || '//Alice';
    this.keypair = keyring.addFromUri(seed);

    console.log('✅ Connected to Substrate node');
    console.log('  Chain:', await this.api.rpc.system.chain());
    console.log('  Version:', await this.api.rpc.system.version());
    console.log('  Signer address:', this.keypair.address);
  }

  async sendSignatureResponse(requestId: Uint8Array, signature: any) {
    const api = this.api;
    const keypair = this.keypair;
    if (!api) throw new Error('Not connected to Substrate');
    if (!keypair) throw new Error('No keypair available for signing');

    // Queue this transaction to prevent nonce conflicts
    return this.queueTransaction(async () => {
      try {
        // Create the transaction
        const respond = api.tx.signet?.respond;
        if (!respond) {
          throw new Error('signet.respond extrinsic unavailable');
        }
        const tx = respond([Array.from(requestId)], [signature]);

        // Wait for the transaction to be included in a block
        return new Promise((resolve, reject) => {
          tx.signAndSend(keypair, (result: any) => {
            const { status, dispatchError } = result;
            if (status.isInBlock) {
              console.log('✅ Signature response sent to Substrate!');
              console.log('  Transaction hash:', status.asInBlock.toHex());
              console.log('  Request ID:', u8aToHex(requestId));

              if (dispatchError) {
                if (dispatchError.isModule && this.api) {
                  const decoded = this.api.registry.findMetaError(
                    dispatchError.asModule
                  );
                  console.error(
                    `❌ Dispatch error: ${decoded.section}.${decoded.name}`
                  );
                  reject(new Error(`${decoded.section}.${decoded.name}`));
                } else {
                  console.error('❌ Dispatch error:', dispatchError.toString());
                  reject(new Error(dispatchError.toString()));
                }
                return;
              }

              resolve(status.asInBlock);
            } else if (
              status.isDropped ||
              status.isInvalid ||
              status.isUsurped
            ) {
              console.error(
                `❌ Signature response failed with status: ${status.type}`
              );
              reject(new Error(`Transaction ${status.type}`));
            }
          }).catch(reject);
        });
      } catch (error) {
        console.error('❌ Failed to send signature response:', error);
        throw error;
      }
    });
  }

  async subscribeToEvents(handlers: {
    onSignatureRequested?: (event: SubstrateSignatureRequest) => Promise<void>;
    onSignatureResponded?: (event: any) => Promise<void>;
  }) {
    if (!this.api) throw new Error('Not connected to Substrate');

    // Subscribe to all events
    const systemEvents = this.api.query.system?.events;
    if (!systemEvents) {
      throw new Error('system.events query unavailable');
    }
    systemEvents((events: Vec<EventRecord>) => {
      events.forEach(async (record: EventRecord) => {
        const { event } = record;

        // Check if this is a Signet pallet event
        if (event.section === 'signet') {
          console.log(`\n📨 Substrate Event: ${event.section}.${event.method}`);

          switch (event.method) {
            case 'SignatureRequested':
              if (handlers.onSignatureRequested) {
                const [
                  sender,
                  payload,
                  keyVersion,
                  deposit,
                  chainId,
                  path,
                  algo,
                  dest,
                  params,
                ] = event.data as unknown as any[];
                const request: SubstrateSignatureRequest = {
                  sender: sender.toString(),
                  payload: new Uint8Array((payload as any).toU8a()),
                  keyVersion: (keyVersion as any).toNumber(),
                  deposit: deposit.toString(),
                  chainId: chainId.toString(),
                  path: path.toString(),
                  algo: algo.toString(),
                  dest: dest.toString(),
                  params: params.toString(),
                };
                await handlers.onSignatureRequested(request);
              }
              break;

            case 'SignatureResponded':
              if (handlers.onSignatureResponded) {
                const [requestId, responder, signature] =
                  event.data as unknown as any[];
                await handlers.onSignatureResponded({
                  requestId: u8aToHex(
                    new Uint8Array((requestId as any).toU8a())
                  ),
                  responder: responder.toString(),
                  signature: signature.toJSON(),
                });
              }
              break;
          }
        }
      });
    });
  }

  async disconnect() {
    if (this.api) {
      await this.api.disconnect();
    }
  }
}
