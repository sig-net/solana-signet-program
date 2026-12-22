# Fakenet Signer

[![npm version](https://img.shields.io/npm/v/fakenet-signer.svg)](https://www.npmjs.com/package/fakenet-signer)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

Multi-chain signature orchestrator that bridges blockchain networks through MPC-based chain signatures. Listens for signature requests on a source chain (Solana CPI events, the Midnight signet signer's notification events, or a Substrate signet pallet). Bidirectional requests from Solana and Midnight are executed on target chains (Ethereum, Bitcoin), monitored to completion, and answered on the source chain. Substrate requests are plain signature requests, answered with the signature.

## Features

- 🔐 **MPC-Based Key Derivation** - Hierarchical deterministic key derivation from a single root key
- 🌉 **Multi-Chain Support** - Execute transactions on Ethereum (EIP-1559 & Legacy) and Bitcoin (PSBT), with extensible architecture for more chains
- 🌙 **Midnight Support**: Polls the signet signer's notification events, signs requests with per-contract derived keys, and posts signatures and respond-bidirectional attestations to the signet responder
- ₿ **Bitcoin Adapters** - Unified interface for Bitcoin operations with mempool.space API and Bitcoin Core RPC support
- 📡 **Event-Driven Architecture** - Subscribes to Solana CPI events for real-time request processing
- ⚡ **Transaction Monitoring** - Intelligent polling with exponential backoff for transaction confirmation
- 🔄 **Bidirectional Responses** - Sign transactions, execute them, and return structured outputs to the source chain
- 💰 **Automatic Gas Funding** - Funds derived addresses from root key when needed (Ethereum)
- 🧪 **Bitcoin Regtest Support** - Docker-based local Bitcoin development with auto-mining and web explorer
- 🛡️ **Type-Safe** - Full TypeScript support with comprehensive type definitions
- 📦 **Dual Package** - Supports both ESM and CommonJS
- 🐳 **Docker Image**: Published to ghcr.io/sig-net/fakenet for containerised deployments

## Installation

```bash
npm install fakenet-signer
# or
yarn add fakenet-signer
# or
pnpm add fakenet-signer
```

## Quick Start

### 1. Environment Setup

Create a `.env` file with required configuration:

```bash
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_PRIVATE_KEY='[1,2,3,...]'  # Keypair array format
MPC_ROOT_KEY=0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef
# The EVM RPC endpoint e.g.:
# - for a local dev node: http://127.0.0.1:8545
# - for sepolia via infura: https://sepolia.infura.io/v3/<api-key-here>
EVM_RPC_URL=http://127.0.0.1:8545
PROGRAM_ID=YourProgramIdHere11111111111111111111111
VERBOSE=true  # Optional: enable detailed logging

# Bitcoin Configuration
BITCOIN_NETWORK=testnet  # Options: regtest, testnet
```

This is the minimal Solana-sourced setup. The full reference, including the `DISABLE_SOLANA`, `SUBSTRATE_WS_URL`, `MIDNIGHT_*`, and `OUTPUT_CACHE_*` variables, is under [Configuration](#configuration).

### 2. Basic Usage

```typescript
import { ChainSignatureServer } from 'fakenet-signer';

const config = {
  solanaRpcUrl: process.env.SOLANA_RPC_URL,
  solanaPrivateKey: process.env.SOLANA_PRIVATE_KEY,
  mpcRootKey: process.env.MPC_ROOT_KEY,
  evmRpcUrl: process.env.EVM_RPC_URL,
  programId: process.env.PROGRAM_ID,
  isDevnet: true,
  verbose: true,
  bitcoinNetwork: 'testnet', // 'regtest' | 'testnet'
};

const server = new ChainSignatureServer(config);
await server.start();

// Graceful shutdown
process.on('SIGINT', async () => {
  await server.shutdown();
  process.exit(0);
});
```

### 3. Run Standalone Server

```bash
npm start
# or
yarn start
```

## Bitcoin Adapters

The package provides a unified interface for Bitcoin operations across different networks. The adapter automatically selects the appropriate backend based on the network configuration:

- **regtest** → Bitcoin Core RPC (localhost:18443)
- **testnet** → mempool.space testnet4 API

Each supported network uses different address prefixes:

- **Testnet**: `tb1q...` addresses
- **Regtest**: `bcrt1q...` addresses

### Quick Start

```typescript
import {
  BitcoinAdapterFactory,
  type IBitcoinAdapter,
  type UTXO,
  type BitcoinTransactionInfo,
} from 'fakenet-signer';

// Auto-selects adapter based on network
const adapter: IBitcoinAdapter = await BitcoinAdapterFactory.create('testnet');

// Monitor transaction
const tx: BitcoinTransactionInfo = await adapter.getTransaction('a1b2c3d4...');
console.log('Confirmations:', tx.confirmations);

// Fetch UTXOs for building transactions
const utxos: UTXO[] = await adapter.getAddressUtxos('tb1q...');
console.log(`Found ${utxos.length} UTXOs`);

// Broadcast signed transaction
const txid = await adapter.broadcastTransaction(signedTxHex);
console.log('Broadcast successful! txid:', txid);
```

### Adapter Types

#### MempoolSpaceAdapter

For testnet using mempool.space API:

```typescript
import { MempoolSpaceAdapter } from 'fakenet-signer';

const adapter = MempoolSpaceAdapter.create('testnet');

// Supported networks:
// - Testnet4: https://mempool.space/testnet4/api
// (regtest uses Bitcoin Core RPC via Docker)
```

#### BitcoinCoreRpcAdapter

For regtest/local development using Bitcoin Core RPC:

```typescript
import { BitcoinCoreRpcAdapter } from 'fakenet-signer';

// Use default regtest config
const adapter = BitcoinCoreRpcAdapter.createRegtestAdapter();

// Or custom config
const customAdapter = new BitcoinCoreRpcAdapter({
  host: 'localhost',
  port: 18443,
  username: 'test',
  password: 'test123',
});

// Regtest-only: fund address (faucet for testing)
if (adapter.fundAddress) {
  const txid = await adapter.fundAddress('bcrt1q...', 10); // Send 10 BTC
  console.log(`Funded address, txid: ${txid}`);
}

// Regtest-only: mine blocks
if (adapter.mineBlocks) {
  const blocks = await adapter.mineBlocks(10, 'bcrt1q...');
  console.log(`Mined ${blocks.length} blocks`);
}
```

#### BitcoinAdapterFactory

Auto-selects the appropriate adapter:

```typescript
import { BitcoinAdapterFactory } from 'fakenet-signer';

// Automatically chooses based on network:
// - 'regtest' -> BitcoinCoreRpcAdapter
// - 'testnet' -> MempoolSpaceAdapter

const adapter = await BitcoinAdapterFactory.create('testnet');

// If regtest not running, throws helpful error message:
// ❌ Bitcoin regtest is not running!
//
// To start bitcoin-regtest with Docker:
//   1. Clone: git clone https://github.com/Pessina/bitcoin-regtest.git
//   2. Run: yarn docker:dev
//   3. Wait for Bitcoin Core to start
//   4. Restart this server
```

### Complete Example: Bitcoin Transaction Lifecycle

```typescript
import {
  BitcoinAdapterFactory,
  type IBitcoinAdapter,
  type UTXO,
} from 'fakenet-signer';
import * as bitcoin from 'bitcoinjs-lib';

async function bitcoinExample() {
  // 1. Setup adapter (auto-selects based on URL)
  const adapter = await BitcoinAdapterFactory.create(
    'https://mempool.space/testnet4/api'
  );

  // 2. Fetch UTXOs for transaction building
  const address = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';
  const utxos: UTXO[] = await adapter.getAddressUtxos(address);

  console.log(
    `Found ${utxos.length} UTXOs with total value: ${utxos.reduce(
      (sum, u) => sum + u.value,
      0
    )} sats`
  );

  // 3. Build PSBT
  const psbt = new bitcoin.Psbt({ network: bitcoin.networks.testnet });

  // Add inputs from UTXOs with witnessUtxo (required for P2WPKH SegWit)
  for (const utxo of utxos.slice(0, 1)) {
    // Use first UTXO
    // For P2WPKH, derive scriptPubKey from address
    const payment = bitcoin.payments.p2wpkh({
      address: address,
      network: bitcoin.networks.testnet,
    });

    psbt.addInput({
      hash: utxo.txid,
      index: utxo.vout,
      witnessUtxo: {
        script: payment.output!, // scriptPubKey for P2WPKH
        value: utxo.value,
      },
    });
  }

  // Add outputs
  psbt.addOutput({
    address: 'tb1q...',
    value: 50000, // 50k sats
  });

  psbt.addOutput({
    address: address, // change
    value: utxos[0].value - 50000 - 1000, // minus fee
  });

  // 4. Sign (with your keypair)
  // const keyPair = ECPair.fromWIF('...', bitcoin.networks.testnet);
  // psbt.signAllInputs(keyPair);
  // psbt.finalizeAllInputs();

  // 5. Broadcast
  const signedTxHex = psbt.extractTransaction().toHex();
  const txid = await adapter.broadcastTransaction(signedTxHex);

  console.log('Transaction broadcast! txid:', txid);

  // 6. Monitor confirmations
  let tx = await adapter.getTransaction(txid);
  while (tx.confirmations < 1) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    tx = await adapter.getTransaction(txid);
    console.log(`Confirmations: ${tx.confirmations}`);
  }

  console.log('Transaction confirmed in block:', tx.blockHeight);
}
```

### IBitcoinAdapter Interface

All adapters implement this unified interface:

```typescript
interface IBitcoinAdapter {
  // Transaction monitoring
  getTransaction(txid: string): Promise<BitcoinTransactionInfo>;
  getCurrentBlockHeight(): Promise<number>;
  isAvailable(): Promise<boolean>;

  // Transaction building & broadcasting
  getAddressUtxos(address: string): Promise<UTXO[]>;
  getTransactionHex(txid: string): Promise<string>;
  broadcastTransaction(txHex: string): Promise<string>;

  // Regtest-only operations (optional)
  mineBlocks?(count: number, address: string): Promise<string[]>;
  fundAddress?(address: string, amount: number): Promise<string>;
}
```

### Types

```typescript
interface BitcoinTransactionInfo {
  txid: string;
  confirmed: boolean;
  blockHeight?: number;
  blockHash?: string;
  confirmations: number;
}

interface UTXO {
  txid: string;
  vout: number;
  value: number; // satoshis
  status?: {
    confirmed: boolean;
    block_height?: number;
  };
}
```

### Bitcoin Regtest Development

For local Bitcoin development, use the Docker-based `bitcoin-regtest` environment:

```bash
# Clone the repository
git clone https://github.com/Pessina/bitcoin-regtest.git
cd bitcoin-regtest

# Build and run with Docker
yarn docker:dev

# View logs
yarn docker:logs

# Stop
yarn docker:stop
```

The Docker container includes:

- **Bitcoin Core** in regtest mode on `localhost:18443`
- **Auto-mining** every 10 seconds (101 initial blocks)
- **Web Explorer UI** at `http://localhost:5173`
- **Pre-configured wallet** with credentials `test:test123`

Then configure your response-server:

```bash
BITCOIN_NETWORK=regtest
```

**Features:**

- ⚡ Zero-config setup
- 🌐 Visual blockchain explorer
- 🔧 Programmatic API access
- 🐳 Single container deployment

See [GitHub](https://github.com/Pessina/bitcoin-regtest) for detailed documentation.

## Midnight

The server can act as the MPC responder for Midnight signet contracts. The leg starts when `MIDNIGHT_INDEXER_URL`, `MIDNIGHT_SIGNER_CONTRACT_ADDRESS` and `MIDNIGHT_RESPONDER_CONTRACT_ADDRESS` are all set (see the environment variable reference below), and it can run alone by setting `DISABLE_SOLANA=true`.

This fakenet serves the compactc 0.38.0-rc.1 stack: signet contracts compiled by compactc 0.38.0-rc.1, the `@sig-net/midnight`, `@sig-net/midnight-responder` and `@sig-net/midnight-serde` packages at 0.28.0-rc.0, and the image `ghcr.io/sig-net/fakenet` from 0.48.0 on. It does not interoperate with the earlier line: contracts compiled by an earlier compactc, earlier `@sig-net/*` packages and fakenet images before 0.48.0 are not compatible with this stack's contracts or its attested output format, so every part of a deployment must come from the same stack.

### Request discovery

Discovery needs only the central signet signer's address. The responder polls that contract's notification events through the Midnight GraphQL indexer (the server's `SignetRequestFeed`, `src/modules/midnight/signet-request-feed.ts`): every requester contract emits a notification through it naming the ledger field where its request map lives, and the feed resolves each notification to an authenticated `SignBidirectionalEvent` read from the requester's own ledger. Forged or not-yet-indexed notifications are dropped and retried, so no requester contract list, compiled caller contract, or ZK keys are needed to read state. The feed dedupes requests in memory only, so after a restart it serves every notified request again: posting twice is acceptable, missing a request is not.

Every response is posted to the signet responder (`@sig-net/midnight-responder`), a separate contract whose `respond` and `respondBidirectional` circuits prove much faster than the signet signer's. The responder joins it through midnight-js with the zk keys that package ships, and clients read the responses from its events.

### Request signing

A request is signed only at key version 2: one at any other key version is dropped before signing, as the MPC drops it, and the drop is logged with the MPC's refusal (`key version N: predates bidirectional keys` below 2, `key version N is not supported` above 2 or for a value that is not an integer). A remaining request is signed only if the MPC can attest its execution: its `outputDeserializationSchema` must be an ABI output schema whose every field is `bool`, `uint256`, `address` or `bytes1` to `bytes32` (`unsupportedEvmOutputFields` in `@sig-net/midnight`). A plain transfer (at most two bytes of input) returns nothing, so its schema must also be empty. A request naming any other type, a plain transfer whose schema declares return values, or a request whose schema cannot be read, is dropped before signing exactly as the MPC drops it: no signature and no attestation are ever posted, and the drop is logged with its reason.

For each remaining request the responder rebuilds the unsigned EVM transaction from the on-ledger, contract-controlled parameters, derives the key version 2 `bidirectional` key of the requesting contract's address and the request's 32-byte path from the MPC root key (`deriveBidirectionalEpsilon` in `@sig-net/midnight`, the derivation clients use for the expected signer), signs it, and posts the ECDSA signature record on-chain via the signet responder's `respond` circuit. The client polls the responder's events for the signature and broadcasts the EVM transaction itself.

### Attestation respond path

Unlike Solana, where the full serialized output travels on-chain in the `RespondBidirectionalEvent`, the Midnight respond carries the MPC's signature, its verdict on the execution (the output kind), the destination block height, the output's byte width, the output's hash and the attestation digest, never the output itself:

1. After the EVM transaction reaches a finalised block, the responder reads a contract call's actual return data via `debug_traceTransaction` (callTracer, top call only: the same request the real MPC sends, which is why `EVM_RPC_URL` must point at a node with the debug namespace enabled) and reads the returned call frame by the MPC's rules (`evmTraceOutputFromCallFrame` in `@sig-net/midnight`). A plain transfer (at most two bytes of input) is not traced. A frame reporting an `error` is refused and retried, and repeated refusals leave the request unanswered. An unsupported trace method stops monitoring and logs the required RPC capability. On Midnight this also leaves the request unanswered, since no execution output can be attested.
2. The attested bytes are `executedEvmRespondOutput` (`@sig-net/midnight`, abi-serde) over the request's `outputDeserializationSchema` alone, the MPC's own rule for a Midnight respond output. A contract call's return data is ABI-decoded per that schema and serialised in Midnight's own format (Compact's `serialize`) as the struct the schema derives (`deriveRespondSchema`): the two version bytes, then one member per field in schema order, a `bool` as one byte, a `uint256` carried whole as 32 little-endian bytes (the ABI word reversed, which a settle circuit narrows in-circuit with `checkedTruncationU128`), an `address` as its 20 bytes and `bytesN` as its N bytes. The schema and the return data must agree: a plain transfer, or a call that returned nothing, attests the two version bytes alone under an empty schema, while return data under an empty schema or none under a non-empty one is refused and leaves the request unanswered. The request record's `respondSerializationSchema` field is reserved and empty on Midnight. The result is the exact unpadded byte string clients recompute at claim time. The output is Midnight's own serialisation, version bytes first, because an integrating contract passes the attested bytes straight to Compact's `deserialize`, with no circuit reshaping them before decoding. The bytes equal the real MPC's only once sig-net/mpc adopts the `signet-midnight-serde` crate at 0.28: until then a real MPC cannot serve contracts of this stack.
3. The responder computes the output hash `outputHash = upgradeFromTransient(transientHash([HashDomain.attestedOutput, serializedOutput]))` and the attestation digest `upgradeFromTransient(transientHash([HashDomain.attestationDigest, requestId, blockHeight, outputKind, serializedOutputLength, outputHash]))`, where `blockHeight` is the finalised EVM block holding the transaction and `outputKind` is `executed`, and ECDSA-signs the digest with the key version 2 `attestation` key of the requesting contract's address, derived from the MPC root key. The digest, the kind, the height, the output width, the output hash and the signature are posted on-chain via `respondBidirectional`. The output itself never travels on-chain.
4. A failed execution is attested the same way over an EMPTY output: a revert under the `failed` kind at the reverted transaction's block, a replacement under the `unviable` kind at the block that took the transaction's nonce. A replacement is attested only as the MPC attests it: the nonce is taken by a sibling, another transaction this responder signed (broadcast or not) from the same account at the same nonce over different unsigned bytes, mined after the request was signed. A nonce taken any other way leaves the request unanswered. The kind and height ride on the posted event, so a client settles a refund on the verified kind at width 0.

Clients obtain the output bytes off-chain (recomputed from the mined transaction's trace, or downloaded from the output cache below), recompute the digest, and verify the posted signature against the response public key their contract pinned at initialisation.

### The output cache

The real MPC, when configured with output storage, uploads the exact bytes each attestation commits to into a public bucket before it posts the attestation, one object per request under `<prefix>/<networkId>/<signerContractAddress>/<requestId>.bin`. The fakenet simulates that bucket in memory and serves it over HTTP on `OUTPUT_CACHE_PORT` (default 3040) under `OUTPUT_CACHE_PREFIX` (default `v1/fakenet`): `GET /v1/fakenet/<networkId>/<signerContractAddress>/<requestId>.bin` answers the raw bytes as `application/octet-stream`, and 404 while the responder has not attested the request yet. A failed or unviable execution stores an empty object, exactly what its attestation commits to.

Point a client's `MpcOutputCacheReader` (`@sig-net/midnight`) at `http://<host>:3040/v1/fakenet` and it reads the fakenet exactly as it reads a real MPC's bucket. The cache is a CONVENIENCE, never an authority: the bytes are unauthenticated, and a client must verify the MPC's posted signature over them before trusting them.

### Tron targets

A request record whose `txParamType` is tron (`executionDest` `tron:728126428`) asks for a Tron `TriggerSmartContract` call. The responder mirrors the real MPC (sig-net/mpc `chain-tron` and node admission), which admits any validity window:

1. **Admission.** The output schema is checked as for an EVM request over the call's calldata: a malformed schema, an unsupported ABI type, or return values declared for a call without calldata refuse the request before signing, with no signature and no attestation ever posted. A record whose `executionDest` does not match its `txParamType` is refused the same way. The validity window is no ground for refusal: a request is signed whatever its `expiration`, and a window that has closed ends `unviable` once watched.
2. **Signing.** The raw transaction is assembled from the record's `TronTriggerSmartContractTxParams` with `owner_address` set to the request's derived key in Tron form (`0x41` plus the same 20 bytes as the derived EVM address, by the same derivation as an EVM request). The MPC signs the txID, `sha256(raw)`, and posts the signature to the signet responder's `respond` circuit exactly like an EVM signature (recovery id 0 or 1). Nothing is read from Tron and nothing is broadcast: the client broadcasts.
3. **Watching** (only when `TRON_RPC_URL` is set). Each tick polls `/walletsolidity/gettransactioninfobyid` for every watched txID. `SUCCESS` attests `executed` at the receipt's block over the receipt's `contractResult[0]`, decoded with the output schema and serialised exactly as an EVM call's traced return data. Return data under an empty schema, a schema without return data, or return data the schema cannot decode parks the request unanswered, as the MPC does. Any failure member (`REVERT`, `OUT_OF_ENERGY`, ...) attests `failed` over an empty output. No receipt, or an unclassifiable one, keeps polling. Once the solidified head's timestamp reaches the transaction's `expiration`, the watcher finds the first solidified block at or past it, resolves the TaPoS reference block and walks the span between them. No inclusion attests `unviable` at that boundary block, and inclusion keeps waiting for the receipt. A reference that matches no solidified block within 28,800 blocks of the boundary starts the walk 28,800 blocks below the boundary, as the MPC does, so `unviable` is attested only after a walk. A read that fails (the provider, a block not yet solidified, nothing solidified past the window) defers the verdict to the next tick.
4. **Attestation.** As for EVM: the signet responder's `respondBidirectional` over the request id, the Tron block height, the kind and the output, which is also stored in the output cache.

Without `TRON_RPC_URL`, Tron requests are still signed but no outcome is ever attested (the MPC behaves the same without `MPC_TRON_ENDPOINT`).

The local Tron chain `tronbox/tre` produces blocks only when transactions arrive. A test that waits on a receipt or an expiry must keep the chain moving itself (for example, a filler TRX transfer whenever the head stalls). The responder never pushes blocks.

## Architecture

### Core Components

#### `ChainSignatureServer`

Main orchestrator that manages the entire signature lifecycle:

- Initializes Solana connection and Anchor program
- Subscribes to CPI events from the on-chain program
- Processes signature requests and bidirectional transactions
- Monitors pending transactions with exponential backoff

#### `CpiEventParser`

Parses Solana CPI events emitted via Anchor's `emit_cpi!` macro:

- Subscribes to program logs
- Extracts events from inner instructions
- Decodes event data using Borsh

#### `CryptoUtils`

Handles cryptographic operations:

- **Epsilon Derivation**: a Solana plain request is signed with the key version 2 `plain` key of its requester and path, and one at another key version is dropped with the refusal the MPC gives once sig-net/mpc#1924 ships (`key version N is not supported`). A bidirectional request is signed with the key version 2 `bidirectional` key of its sender and path and attested with the key version 2 `attestation` key of its sender, and one at another key version is dropped with the MPC's refusal
- **Key Derivation**: `derived_key = (root_key + epsilon) % secp256k1_n`
- **Signature Formatting**: Converts ECDSA signatures to Solana format

#### `EthereumTransactionProcessor`

Signs and prepares transactions:

- Supports EIP-1559 and Legacy Ethereum transactions
- Decodes RLP, signs, and re-encodes with signature
- Auto-funds derived addresses when needed

#### `EthereumMonitor`

Monitors Ethereum transaction lifecycle:

- Waits for receipts to reach the finalised destination height
- Signs every EVM request whatever its nonce, as the MPC does. A nonce already spent at the finalised signing block leaves a Midnight request unanswered and gets a Solana request the signed error response
- Bounds replacement lookup to blocks after the signing block. The RPC must retain account state over that interval, so long-pending requests can still require archive access
- Records every transaction it signs, broadcast or not, so a request whose nonce a sibling takes (another signed transaction from the same account at the same nonce, over different unsigned bytes) resolves as replaced at the sibling's block
- Resolves any other consumer of the nonce as the MPC does: no attestation for Midnight, the signed error response for Solana
- Detects: pending, success, reverted, replaced states
- Extracts return values from contract calls
- Provider caching for efficiency

#### `BitcoinTransactionProcessor`

Builds per-input signing plans from PSBTs:

- Parses PSBT (Partially Signed Bitcoin Transaction)
- Validates SegWit metadata (witnessUtxo)
- Computes canonical txid and BIP-143 sighashes per input
- Allows MPC services to emit one signature per UTXO

#### `BitcoinMonitor`

Monitors Bitcoin transaction lifecycle:

- Uses adapter pattern for regtest/testnet only
- Tracks confirmations (default 1)
- Auto-selects Bitcoin Core RPC or mempool.space API
- Drops pending jobs if any prevout is spent elsewhere
- Caches adapters for efficiency

#### `MidnightMonitor`

Runs the Midnight leg end to end:

- Polls the signet signer's notification events via the GraphQL indexer
- Resolves notifications to authenticated requests from each requester's ledger
- Posts signature responses and respond-bidirectional attestations to the signet responder
- Serialises all contract writes behind a single queue (the private-state store is single-writer)

#### `OutputCache`

The in-memory twin of the MPC's output cache bucket: the Midnight monitor stores each attestation's exact bytes in it before posting, and the server serves them under the bucket's layout (a convenience, never an authority: clients signature-verify what they download).

#### Output serialization

Handled inside `ChainSignatureServer`, per source chain:

- **Borsh**: Solana responses, the decoded output encoded against the request's respond schema
- **Midnight's serialisation**: Midnight responses, built from the traced execution and the output schema by `executedEvmRespondOutput` in `@sig-net/midnight` (abi-serde), version bytes first

## API Reference

### `ChainSignatureServer`

```typescript
class ChainSignatureServer {
  constructor(config: ServerConfig);
  async start(): Promise<void>;
  async shutdown(): Promise<void>;
}
```

#### `ServerConfig`

```typescript
interface ServerConfig {
  disableSolana?: boolean; // Skip the entire Solana leg (Midnight-only runs)
  solanaRpcUrl: string; // Solana RPC endpoint
  solanaPrivateKey?: string; // Server keypair (JSON array format), required unless disableSolana
  mpcRootKey: string; // Hex private key for MPC derivations
  evmRpcUrl: string; // EVM JSON-RPC endpoint (credential in the URL if hosted)
  programId?: string; // Solana program ID, required unless disableSolana
  isDevnet: boolean; // Network flag
  signatureDeposit?: string; // Optional deposit amount
  chainId?: string; // Optional chain identifier
  verbose?: boolean; // Enable detailed logging
  bitcoinNetwork: 'regtest' | 'testnet'; // Bitcoin adapter selection
  backfillBatchSize?: number; // Solana backfill batch size
  backfillMaxBatchSize?: number; // Solana backfill batch cap
  lastBackfillSignature?: string; // Solana backfill cursor
  substrateWsUrl?: string; // Substrate node WS URL, enables Substrate plain signing
  midnightNetworkId?: string; // Midnight network id (default 'undeployed')
  midnightIndexerUrl?: string; // Midnight indexer GraphQL URL (required for the Midnight leg)
  midnightIndexerWsUrl?: string; // Indexer WS URL (derived from midnightIndexerUrl when unset)
  midnightNodeUrl?: string; // Midnight node RPC URL (default http://localhost:9944)
  midnightProofServerUrl?: string; // Proof server URL (default http://localhost:6300)
  midnightSignerContractAddress?: string; // Deployed signet signer (required for the Midnight leg)
  midnightResponderContractAddress?: string; // Deployed signet responder (required for the Midnight leg)
  midnightWalletSeed?: string; // Responder wallet seed (defaults to the genesis account seed)
  outputCachePort?: number; // output cache simulation port (default 3040)
  outputCachePrefix?: string; // output cache object prefix (default 'v1/fakenet')
  tronRpcUrl?: string; // java-tron HTTP API base URL, enables the Tron watcher
  tronApiKey?: string; // TronGrid TRON-PRO-API-KEY (requires tronRpcUrl)
}
```

### Exported Utilities

```typescript
// Crypto utilities
import { CryptoUtils } from 'fakenet-signer';
await CryptoUtils.derivePlainSigningKey(
  path,
  predecessor,
  basePrivateKey,
  keyVersion
);
CryptoUtils.deriveBidirectionalSigningKey(
  path,
  sender,
  basePrivateKey,
  keyVersion
);
CryptoUtils.deriveAttestationSigningKey(sender, basePrivateKey);
await CryptoUtils.signMessage(msgHash, privateKeyHex);
await CryptoUtils.signBidirectionalResponse(
  requestId,
  output,
  basePrivateKey,
  sender
);

// Transaction processing
import { EthereumTransactionProcessor } from 'fakenet-signer';
await EthereumTransactionProcessor.processTransactionForSigning(
  rlpEncodedTx,
  privateKey,
  caip2Id,
  config
);

// Ethereum monitoring
import { EthereumMonitor } from 'fakenet-signer';
await EthereumMonitor.waitForTransactionAndGetOutput(
  txHash,
  caip2Id,
  schema,
  fromAddress,
  nonce,
  signedAtBlock,
  config
);

// Bitcoin adapters
import {
  type IBitcoinAdapter,
  type BitcoinTransactionInfo,
  type UTXO,
  MempoolSpaceAdapter,
  BitcoinCoreRpcAdapter,
  BitcoinAdapterFactory,
} from 'fakenet-signer';

// Bitcoin transaction processing
import { BitcoinTransactionProcessor } from 'fakenet-signer';
const plan = BitcoinTransactionProcessor.createSigningPlan(psbtBytes, config);
for (const input of plan.inputs) {
  // Sign input.sighash with your derived key and respond per input
}

// Bitcoin monitoring
import { BitcoinMonitor } from 'fakenet-signer';
await BitcoinMonitor.waitForTransactionAndGetOutput(
  txid,
  plan.inputs.map(({ prevTxid, vout }) => ({ txid: prevTxid, vout })),
  config
);

// Request ID generation
import { RequestIdGenerator } from 'fakenet-signer';

// For bidirectional sign-and-respond flows (with transaction execution & monitoring)
RequestIdGenerator.generateSignBidirectionalRequestId(
  sender,
  txData,
  caip2Id,
  keyVersion,
  path,
  algo,
  dest,
  params
);

// For simple signature requests (signature only, no execution)
RequestIdGenerator.generateSignRequestId(
  addr,
  payload,
  path,
  keyVersion,
  chainId,
  algo,
  dest,
  params
);

// CPI event parsing
import { CpiEventParser } from 'fakenet-signer';
CpiEventParser.subscribeToCpiEvents(connection, program, eventHandlers);

// Chain utilities
import { getNamespaceFromCaip2, getSerializationFormat } from 'fakenet-signer';
```

### Event Types

```typescript
interface SignBidirectionalEvent {
  sender: PublicKey;
  serializedTransaction: Buffer;
  caip2Id: string;
  keyVersion: number;
  deposit: bigint;
  path: string;
  algo: string;
  dest: string;
  params: string;
  outputDeserializationSchema: Buffer;
  respondSerializationSchema: Buffer;
}

interface SignatureRequestedEvent {
  sender: PublicKey;
  payload: number[];
  keyVersion: number;
  deposit: bigint;
  chainId: string;
  path: string;
  algo: string;
  dest: string;
  params: string;
  feePayer: PublicKey | null;
}
```

## Workflows

### Bidirectional Sign & Respond (Ethereum)

```
1. Receive SignBidirectionalEvent from Solana
2. Generate deterministic request ID from full transaction data
3. Derive signing key from path + sender
4. Sign transaction → get txHash + signature
5. Respond to Solana with signature immediately
6. Monitor transaction on Ethereum (exponential backoff)
7. On success:
   - Extract output (trace the mined call for contract calls)
   - Serialize output
   - Sign: keccak256(request_id + output)
   - Send respond_bidirectional to Solana
8. On error:
   - Send signed error response (0xDEADBEEF prefix)
```

### Bidirectional Sign & Respond (Bitcoin)

```
1. Receive SignBidirectionalEvent from Solana (contains PSBT bytes)
2. Extract canonical txid from PSBT (excludes witness data)
3. Generate deterministic request ID from txid (NOT full PSBT)
4. Derive signing key from path + sender
5. Sign PSBT inputs → return signed PSBT
6. Respond to Solana with signature immediately
7. Client broadcasts signed PSBT to Bitcoin network
8. Monitor transaction on Bitcoin (slower polling - 10s intervals):
   - Testnet: wait for 1 confirmation
   - Mainnet: wait for 6 confirmations
9. On success:
   - Return success=true (no contract output for Bitcoin)
   - Sign: keccak256(request_id + output)
   - Send respond_bidirectional to Solana
10. On error:
    - Send signed error response (0xDEADBEEF prefix)
```

**Key Difference:** Bitcoin uses txid (canonical, 32 bytes) for request ID generation, while Ethereum uses full transaction data. This ensures deterministic request IDs that work across different PSBT representations of the same transaction.

### Bidirectional Sign & Respond (Midnight)

```
1. Discover the request via the signet signer's notification events (indexer poll)
2. Resolve it to an authenticated SignBidirectionalEvent from the requester's ledger
3. Drop the request unless it is at key version 2, then derive the key version 2 bidirectional key from the requesting contract + path
4. Sign the EVM transaction, post the signature record to the signet responder (respond circuit)
5. Client broadcasts the EVM transaction, and the server monitors it
6. On success:
   - Extract a contract call's return data (debug_traceTransaction, plain transfers are not traced)
   - Build the respond bytes from the trace and the output schema (executedEvmRespondOutput)
   - Sign the attestation digest
     upgradeFromTransient(transientHash([HashDomain.attestationDigest, request_id, block_height, output_kind, output_length, output_hash])),
     where output_hash = upgradeFromTransient(transientHash([HashDomain.attestedOutput, serialized_output]))
     with the requesting contract's key version 2 attestation key
   - Post the respondBidirectional record (request id, block height, output kind, output width, output hash, digest, signature) on-chain
7. On error:
   - Attest an EMPTY output the same way: kind `failed` at the reverted transaction's block, or
     `unviable` at the block where a sibling this responder signed took its nonce
   - Attest nothing when any other transaction took the nonce
```

See the [Midnight](#midnight) section for the full detail.

### Simple Signature Request

```
1. Receive SignatureRequestedEvent
2. Generate request ID
3. Derive signing key
4. Sign payload hash
5. Respond to Solana with signature
```

## CAIP-2 Chain IDs

Supported chain identifiers:

**Ethereum (namespace: eip155)**

- `eip155:1` - Ethereum Mainnet (ABI serialization)
- `eip155:11155111` - Sepolia Testnet (ABI serialization)

**Bitcoin (namespace: bip122)**

- `bip122:000000000019d6689c085ae165831e93` - Bitcoin Mainnet (6 confirmations)
- `bip122:000000000933ea01ad0ee984209779ba` - Bitcoin Testnet4 (1 confirmation)
- `bip122:00000008819873e925422c1ff0f99f7c` - Bitcoin Signet (1 confirmation)

**Solana (namespace: solana)**

- `solana:mainnet` - Solana Mainnet (Borsh serialization)
- `solana:devnet` - Solana Devnet (Borsh serialization)
- `solana:localnet` - Solana Localnet (Borsh serialization)

## Configuration

### Environment Variables

Loaded from the repo-root `.env` (or the process environment) and validated at startup:

| Variable                              | Required                      | Description                                                                                                                                      |
| ------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MPC_ROOT_KEY`                        | yes                           | Hex private key (`0x` + 64 hex chars) all chain keys derive from                                                                                 |
| `EVM_RPC_URL`                         | yes                           | EVM JSON-RPC endpoint (credential in the URL if hosted). Must support `debug_traceTransaction` (contract calls are traced), checked at first use |
| `SOLANA_RPC_URL`                      | no (default devnet)           | Solana RPC endpoint (default `https://api.devnet.solana.com`)                                                                                    |
| `SOLANA_PRIVATE_KEY`                  | unless `DISABLE_SOLANA`       | Server keypair in JSON array format                                                                                                              |
| `PROGRAM_ID`                          | unless `DISABLE_SOLANA`       | Solana program ID of the chain signatures contract                                                                                               |
| `DISABLE_SOLANA`                      | no                            | `true` or `1` skips the entire Solana leg, for Midnight-only runs                                                                                |
| `VERBOSE`                             | no                            | `true` enables detailed logging                                                                                                                  |
| `BITCOIN_NETWORK`                     | no (default `testnet`)        | `regtest` (Bitcoin Core RPC) or `testnet` (mempool.space testnet4 API)                                                                           |
| `SUBSTRATE_WS_URL`                    | no                            | Substrate node WebSocket URL, enables Substrate (signet pallet) plain signing                                                                    |
| `MIDNIGHT_NETWORK_ID`                 | no (default `undeployed`)     | Midnight network id                                                                                                                              |
| `MIDNIGHT_INDEXER_URL`                | for the Midnight leg          | Midnight indexer GraphQL URL. The Midnight leg starts only when this and both contract addresses are set                                         |
| `MIDNIGHT_INDEXER_WS_URL`             | no                            | Indexer GraphQL WebSocket URL, derived from `MIDNIGHT_INDEXER_URL` (http to ws) when unset                                                       |
| `MIDNIGHT_NODE_URL`                   | no (default `localhost:9944`) | Midnight node RPC URL                                                                                                                            |
| `MIDNIGHT_PROOF_SERVER_URL`           | no (default `localhost:6300`) | Midnight proof server URL                                                                                                                        |
| `MIDNIGHT_SIGNER_CONTRACT_ADDRESS`    | for the Midnight leg          | Address of the deployed central signet signer whose notification events the responder polls                                                      |
| `MIDNIGHT_RESPONDER_CONTRACT_ADDRESS` | for the Midnight leg          | Address of the deployed signet responder the responses are posted to                                                                             |
| `MIDNIGHT_WALLET_SEED`                | no (default genesis seed)     | Seed of the Midnight wallet the responder posts responses from                                                                                   |
| `OUTPUT_CACHE_PORT`                   | no (default `3040`)           | TCP port the output cache simulation is served on                                                                                                |
| `OUTPUT_CACHE_PREFIX`                 | no (default `v1/fakenet`)     | Object prefix of the output cache simulation, the MPC's `publisher.output_storage.prefix` twin                                                   |
| `TRON_RPC_URL`                        | for the Tron watcher          | java-tron HTTP API base URL (e.g. `http://localhost:9090` for TRE). Enables watching Tron-targeted Midnight requests                             |
| `TRON_API_KEY`                        | no                            | TronGrid `TRON-PRO-API-KEY`; requires `TRON_RPC_URL`                                                                                             |

### Transaction Monitoring

- **Poll Interval**: 5 seconds (configurable via `CONFIG.POLL_INTERVAL_MS`)
- **Exponential Backoff (Ethereum)**:
  - 0-5 checks: every 5s
  - 6-10 checks: every 10s
  - 11-20 checks: every 30s
  - 20+ checks: every 60s
- **Exponential Backoff (Bitcoin)**:
  - 0-5 checks: every 10s
  - 6-10 checks: every 30s
  - 10+ checks: every 60s
  - Bitcoin has slower block times (~10 min) so polling is less frequent

### Gas Funding

For Ethereum transactions, the server automatically funds derived addresses:

```typescript
gasNeeded = gasLimit * maxFeePerGas + value;
if (balance < gasNeeded) {
  fundingWallet.sendTransaction({
    to: derivedAddress,
    value: gasNeeded - balance,
  });
}
```

## Security Model

1. **MPC Root Key** - Single sensitive key derives all child keys deterministically
2. **Deterministic Derivation** - Same inputs always produce same derived key (verifiable)
3. **Signed Responses** - All responses include signature over `request_id + data`
4. **Request ID Hashing** - Prevents replay/tampering attacks

## TypeScript Support

Full type definitions are included:

```typescript
import type {
  ServerConfig,
  SignBidirectionalEvent,
  SignatureRequestedEvent,
  PendingTransaction,
  TransactionOutput,
  SignatureResponse,
  ProcessedTransaction,
} from 'fakenet-signer';
```

## Docker

The server is published as a container image at `ghcr.io/sig-net/fakenet` (tagged per release plus `latest`, linux/amd64 and linux/arm64, pushed by the repository's `fakenet-v*` tag workflow). Images from 0.48.0 on serve the compactc 0.38.0-rc.1 stack described under [Midnight](#midnight), and earlier images do not interoperate with it. The image is based on `node:24-bookworm-slim`: a glibc base is required by the Midnight SDKs' native artifacts, and the Node version satisfies the midnight-js SDKs' Node 22 floor. Configuration comes entirely from the environment (there is no `.env` file inside the image).

Run it directly:

```bash
docker run --rm \
  -e MPC_ROOT_KEY=0x... \
  -e EVM_RPC_URL=http://host.docker.internal:8545 \
  -e DISABLE_SOLANA=true \
  -e MIDNIGHT_INDEXER_URL=http://host.docker.internal:8088/api/v3/graphql \
  -e MIDNIGHT_SIGNER_CONTRACT_ADDRESS=0200... \
  -e MIDNIGHT_RESPONDER_CONTRACT_ADDRESS=0200... \
  -p 3040:3040 \
  ghcr.io/sig-net/fakenet:latest
```

Or from a compose file:

```yaml
services:
  fakenet:
    image: ghcr.io/sig-net/fakenet:latest
    environment:
      MPC_ROOT_KEY: '0x...'
      EVM_RPC_URL: 'http://anvil:8545'
      DISABLE_SOLANA: 'true'
      MIDNIGHT_INDEXER_URL: 'http://indexer:8088/api/v3/graphql'
      MIDNIGHT_SIGNER_CONTRACT_ADDRESS: '0200...'
      MIDNIGHT_RESPONDER_CONTRACT_ADDRESS: '0200...'
    ports:
      - '3040:3040'
```

To build locally, run from the repository root (the build needs the workspace lockfile):

```bash
docker build -f fakenet-signer/Dockerfile -t ghcr.io/sig-net/fakenet:dev .
```

## Publishing

### Beta Release

To publish a beta version to npm:

```bash
yarn publish:beta
```

This will:

1. Bump version to next prerelease (e.g., `1.0.0` → `1.0.1-beta.0`)
2. Build the package
3. Publish to npm with `beta` tag

Users can install beta versions:

```bash
npm install fakenet-signer@beta
```

### Official Release

To publish an official release:

```bash
# For patch version (1.0.0 → 1.0.1)
yarn version:patch && yarn publish:official

# For minor version (1.0.0 → 1.1.0)
yarn version:minor && yarn publish:official

# For major version (1.0.0 → 2.0.0)
yarn version:major && yarn publish:official
```

**Note**: Requires npm authentication (`npm login`) and publish permissions.

## Contributing

Contributions are welcome! Please ensure:

- Code passes `yarn lint`
- Code is formatted with `yarn format`
- Types check with `yarn typecheck`

## License

MIT

## Related

- [Anchor Framework](https://www.anchor-lang.com/)
- [Solana Web3.js](https://solana-labs.github.io/solana-web3.js/)
- [Ethers.js](https://docs.ethers.org/)
- [CAIP-2: Chain ID Specification](https://github.com/ChainAgnostic/CAIPs/blob/master/CAIPs/caip-2.md)
