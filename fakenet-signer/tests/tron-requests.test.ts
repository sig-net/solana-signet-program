import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { ethers } from 'ethers';
import {
  buildTronRawTransaction,
  contractAddressFromHex,
  deriveTronAddress,
  OutputKind,
  type SignBidirectionalEvent,
  type TronTriggerSmartContractTxParams,
  TxParamType,
  tronTransactionId,
} from '@sig-net/midnight';
import {
  MidnightMonitor,
  type MidnightSigningRequest,
} from '../src/modules/MidnightMonitor';
import { TronWatcher, type TronWatch } from '../src/modules/tron/TronWatcher';
import {
  MAX_EXPIRATION_SPAN_MS,
  tronExpiryRejection,
} from '../src/modules/tron/TronSigning';
import { ChainSignatureServer } from '../src/server/ChainSignatureServer';
import { serverConfigSchema, type ServerConfig } from '../src/types';

const MPC_ROOT_KEY = '0x' + '01'.repeat(32);
const CONFIG: ServerConfig = {
  disableSolana: true,
  solanaRpcUrl: 'http://unused.invalid',
  evmRpcUrl: 'http://unused.invalid',
  mpcRootKey: MPC_ROOT_KEY,
  isDevnet: false,
  bitcoinNetwork: 'regtest',
  midnightIndexerUrl: 'http://unused.invalid',
  midnightSignerContractAddress: 'unused',
  midnightResponderContractAddress: 'unused',
  tronRpcUrl: 'http://unused.invalid:9090',
};
const PREDECESSOR = '22'.repeat(32);
const PATH = new Uint8Array(32).fill(0x07);
// The registered Tron CAIP-2 id (ChainAgnostic namespaces, tron/caip2.md),
// kept as a literal so the tests fail if the code regresses to another id.
const TRON_EXECUTION_DEST = 'tron:728126428';

const TRON_PARAMS: TronTriggerSmartContractTxParams = {
  refBlockBytes: Uint8Array.from([0x0c, 0x1f]),
  refBlockHash: Uint8Array.from(Buffer.from('1de35fa4b5b31af5', 'hex')),
  timestamp: 1_792_220_496_000n,
  expiration: 1_792_220_556_000n,
  feeLimit: 50_000_000n,
  contractAddress: Uint8Array.from([0x41, ...new Uint8Array(20).fill(0xcd)]),
  callValue: 0n,
  calldata: {
    is_some: true,
    value: {
      selector: Uint8Array.from([0xa9, 0x05, 0x9c, 0xbb]),
      noWords: 2n,
      words: [new Uint8Array(32).fill(0x11), new Uint8Array(32).fill(0x22)],
    },
  },
};

const BOOL_SCHEMA = new TextEncoder().encode(
  '[{"name":"success","type":"bool"}]'
);

function paddedAscii(text: string): Uint8Array {
  const out = new Uint8Array(64);
  out.set(new TextEncoder().encode(text));
  return out;
}

function tronRecord(
  overrides: Partial<
    SignBidirectionalEvent<TronTriggerSmartContractTxParams>
  > = {}
): SignBidirectionalEvent<TronTriggerSmartContractTxParams> {
  return {
    keyVersion: 2n,
    sender: contractAddressFromHex(PREDECESSOR),
    path: PATH,
    algo: 0,
    txParamType: TxParamType.tronTriggerSmartContract,
    txParams: TRON_PARAMS,
    executionDest: paddedAscii(TRON_EXECUTION_DEST),
    signatureDest: 0,
    params: new Uint8Array(64),
    outputDeserializationSchema: BOOL_SCHEMA,
    respondSerializationSchema: new Uint8Array(0),
    ...overrides,
  };
}

function toRequest(
  record: SignBidirectionalEvent<TronTriggerSmartContractTxParams>,
  blockTimestamp?: Date
): MidnightSigningRequest {
  const monitor = MidnightMonitor.fromServerConfig(CONFIG, {} as never);
  assert.ok(monitor);
  return monitor['toSigningRequest'](
    PREDECESSOR,
    '33'.repeat(32) as never,
    record,
    blockTimestamp
  );
}

function mockMidnight(t: TestContext) {
  const signatures = t.mock.method(
    MidnightMonitor.prototype,
    'postTronSignature',
    async () => {}
  );
  const evmBuilds = t.mock.method(
    MidnightMonitor.prototype,
    'buildSerializedTransaction',
    () => {
      throw new Error('a Tron request must not take the EVM path');
    }
  );
  const watches = t.mock.method(TronWatcher.prototype, 'watch', () => {});
  return { signatures, evmBuilds, watches };
}

test('a Tron record routes to a flat view with no EVM params and its CAIP-2 id', () => {
  const request = toRequest(tronRecord());
  assert.equal(request.evmParams, undefined);
  assert.equal(request.caip2Id, TRON_EXECUTION_DEST);
  assert.equal(request.calldata.selector, '0xa9059cbb');
  assert.equal(request.calldata.words.length, 2);
});

test('a Tron request is signed over sha256(raw) with the derived key as owner, then watched', async (t) => {
  const { signatures, evmBuilds, watches } = mockMidnight(t);
  const server = new ChainSignatureServer(CONFIG);
  await server['handleMidnightSigningRequest'](toRequest(tronRecord()));

  assert.equal(evmBuilds.mock.callCount(), 0);
  assert.equal(signatures.mock.callCount(), 1);
  const posted = signatures.mock.calls[0]?.arguments[0] as {
    requestId: string;
    signature: ethers.Signature;
    txid: string;
  };

  const owner = deriveTronAddress(
    ethers.SigningKey.computePublicKey(MPC_ROOT_KEY, false),
    PREDECESSOR,
    Buffer.from(PATH).toString('hex')
  );
  const txid = tronTransactionId(
    buildTronRawTransaction(TRON_PARAMS, owner.bytes)
  );
  assert.equal(posted.txid, Buffer.from(txid).toString('hex'));
  assert.equal(posted.requestId, '0x' + '33'.repeat(32));
  assert.ok(posted.signature.yParity === 0 || posted.signature.yParity === 1);
  assert.equal(
    ethers.recoverAddress(txid, posted.signature).toLowerCase(),
    '0x' + Buffer.from(owner.bytes.subarray(1)).toString('hex')
  );

  assert.equal(watches.mock.callCount(), 1);
  const watch = watches.mock.calls[0]?.arguments[0] as TronWatch;
  assert.equal(watch.txid, posted.txid);
  assert.equal(watch.sender, PREDECESSOR);
  assert.equal(watch.window.expiration, TRON_PARAMS.expiration);
  assert.deepEqual(watch.outputDeserializationSchema, BOOL_SCHEMA);
  assert.equal(watch.isContractCall, true);
});

for (const [name, record] of [
  ['the bool output schema', tronRecord()],
  [
    'an empty output schema',
    tronRecord({ outputDeserializationSchema: new Uint8Array(0) }),
  ],
  [
    'a zero-padded output schema',
    tronRecord({ outputDeserializationSchema: new Uint8Array(16) }),
  ],
  [
    'a NUL-padded bool output schema',
    tronRecord({
      outputDeserializationSchema: Uint8Array.from([
        ...BOOL_SCHEMA,
        ...new Uint8Array(6),
      ]),
    }),
  ],
  [
    'a non-empty respond schema',
    tronRecord({ respondSerializationSchema: BOOL_SCHEMA }),
  ],
] as const) {
  test(`a Tron request with ${name} is admitted, signed and watched`, async (t) => {
    const { signatures, watches } = mockMidnight(t);
    const server = new ChainSignatureServer(CONFIG);
    await server['handleMidnightSigningRequest'](toRequest(record));
    assert.equal(signatures.mock.callCount(), 1);
    assert.equal(watches.mock.callCount(), 1);
  });
}

for (const [name, record] of [
  [
    'a malformed output schema',
    tronRecord({
      outputDeserializationSchema: new TextEncoder().encode('not json'),
    }),
  ],
  [
    'an unsupported output type',
    tronRecord({
      outputDeserializationSchema: new TextEncoder().encode(
        '[{"name":"s","type":"string"}]'
      ),
    }),
  ],
  [
    'an output schema on a call without calldata',
    tronRecord({
      txParams: {
        ...TRON_PARAMS,
        calldata: { ...TRON_PARAMS.calldata, is_some: false },
      },
    }),
  ],
  [
    'an EVM execution destination',
    tronRecord({ executionDest: paddedAscii('eip155:1') }),
  ],
] as const) {
  test(`a Tron request with ${name} is parked: never signed, never answered`, async (t) => {
    const { signatures, evmBuilds, watches } = mockMidnight(t);
    const server = new ChainSignatureServer(CONFIG);
    await server['handleMidnightSigningRequest'](toRequest(record));
    assert.equal(signatures.mock.callCount(), 0);
    assert.equal(evmBuilds.mock.callCount(), 0);
    assert.equal(watches.mock.callCount(), 0);
  });
}

test('an evmType2 request naming the Tron destination is dropped before signing', async (t) => {
  const { evmBuilds } = mockMidnight(t);
  const server = new ChainSignatureServer(CONFIG);
  await server['handleMidnightSigningRequest']({
    ...toRequest(tronRecord()),
    signetRequest: {
      ...tronRecord(),
      txParamType: TxParamType.evmType2,
    } as never,
  });
  assert.equal(evmBuilds.mock.callCount(), 0);
});

test('the Tron expiry bound refuses exactly where the MPC does, in its units', () => {
  const source = 1_792_220_556n;
  const sourceMs = source * 1000n;
  assert.match(
    tronExpiryRejection(sourceMs, source) ?? '',
    /validity window closed at the source block/
  );
  assert.equal(tronExpiryRejection(sourceMs + 1n, source), undefined);
  assert.equal(
    tronExpiryRejection(sourceMs + MAX_EXPIRATION_SPAN_MS, source),
    undefined
  );
  assert.match(
    tronExpiryRejection(sourceMs + MAX_EXPIRATION_SPAN_MS + 1n, source) ?? '',
    /exceeds the cap/
  );
  assert.equal(MAX_EXPIRATION_SPAN_MS, 86_400_000n);
  assert.equal(tronExpiryRejection(0n, undefined), undefined);
});

for (const [name, blockMs, expiration, admitted] of [
  [
    'an expiration at the source block time',
    1_792_220_556_000,
    TRON_PARAMS.expiration,
    false,
  ],
  [
    'an expiration one millisecond past the source block time',
    1_792_220_556_000,
    TRON_PARAMS.expiration + 1n,
    true,
  ],
  [
    'an expiration in the source block second, its milliseconds truncated',
    1_792_220_555_999,
    TRON_PARAMS.expiration,
    true,
  ],
  [
    'an expiration exactly 24 h past the source block time',
    1_792_134_156_000,
    TRON_PARAMS.expiration,
    true,
  ],
  [
    'an expiration one millisecond past the 24 h cap',
    1_792_134_156_000,
    TRON_PARAMS.expiration + 1n,
    false,
  ],
  [
    'no source block time (the bound is skipped)',
    undefined,
    TRON_PARAMS.expiration + 10n * 86_400_000n,
    true,
  ],
] as const) {
  test(`a Tron request with ${name} is ${admitted ? 'signed' : 'dropped'}`, async (t) => {
    const { signatures, watches } = mockMidnight(t);
    const server = new ChainSignatureServer(CONFIG);
    await server['handleMidnightSigningRequest'](
      toRequest(
        tronRecord({ txParams: { ...TRON_PARAMS, expiration } }),
        blockMs === undefined ? undefined : new Date(blockMs)
      )
    );
    assert.equal(signatures.mock.callCount(), admitted ? 1 : 0);
    assert.equal(watches.mock.callCount(), admitted ? 1 : 0);
  });
}

test('without TRON_RPC_URL a Tron request is signed but never watched', async (t) => {
  const { signatures, watches } = mockMidnight(t);
  const server = new ChainSignatureServer({ ...CONFIG, tronRpcUrl: undefined });
  assert.equal(server['tronWatcher'], null);
  await server['handleMidnightSigningRequest'](toRequest(tronRecord()));
  assert.equal(signatures.mock.callCount(), 1);
  assert.equal(watches.mock.callCount(), 0);
});

test('Tron outcomes are attested over the watched output, kind and height', async (t) => {
  const attestations: unknown[][] = [];
  t.mock.method(
    MidnightMonitor.prototype,
    'signAndBroadcastResponse',
    async (...args: unknown[]) => {
      attestations.push(args);
    }
  );
  const server = new ChainSignatureServer(CONFIG);
  const watch: TronWatch = {
    requestId: '0x' + '33'.repeat(32),
    txid: 'ab'.repeat(32),
    sender: PREDECESSOR,
    window: { ...TRON_PARAMS },
    outputDeserializationSchema: BOOL_SCHEMA,
    isContractCall: true,
  };
  const empty = new Uint8Array(0);
  await server['attestTronOutcome'](
    watch,
    'executed',
    7n,
    Uint8Array.from([0])
  );
  await server['attestTronOutcome'](watch, 'failed', 8n, empty);
  await server['attestTronOutcome'](watch, 'unviable', 9n, empty);
  assert.deepEqual(
    attestations.map(([requestId, output, sender, height, kind]) => [
      ethers.hexlify(requestId as Uint8Array),
      ethers.hexlify(output as Uint8Array),
      sender,
      height,
      kind,
    ]),
    [
      [watch.requestId, '0x00', PREDECESSOR, 7n, OutputKind.executed],
      [watch.requestId, '0x', PREDECESSOR, 8n, OutputKind.failed],
      [watch.requestId, '0x', PREDECESSOR, 9n, OutputKind.unviable],
    ]
  );
});

test('the Tron leg starts only with an endpoint and a Midnight leg', () => {
  assert.ok(
    new ChainSignatureServer(CONFIG)['tronWatcher'] instanceof TronWatcher
  );
  assert.equal(
    new ChainSignatureServer({ ...CONFIG, tronRpcUrl: undefined })[
      'tronWatcher'
    ],
    null
  );
  assert.equal(
    new ChainSignatureServer({
      ...CONFIG,
      midnightIndexerUrl: undefined,
      midnightSignerContractAddress: undefined,
      midnightResponderContractAddress: undefined,
    })['tronWatcher'],
    null
  );
  assert.equal(
    serverConfigSchema.safeParse({ ...CONFIG, tronRpcUrl: 'not a url' })
      .success,
    false
  );
  assert.equal(
    serverConfigSchema.safeParse({
      ...CONFIG,
      tronRpcUrl: undefined,
      tronApiKey: 'key',
    }).success,
    false
  );
});
