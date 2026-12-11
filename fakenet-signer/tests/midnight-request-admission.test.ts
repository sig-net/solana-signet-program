import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type AnySignBidirectionalEvent,
  contractAddressFromHex,
  TxParamType,
} from '@sig-net/midnight';
import { MidnightMonitor } from '../src/modules/MidnightMonitor';
import { midnightRequestRejection } from '../src/modules/midnight/request-admission';
import { TronWatcher } from '../src/modules/tron/TronWatcher';
import { ChainSignatureServer } from '../src/server/ChainSignatureServer';
import type { ServerConfig } from '../src/types';

const READ_ADDRESS = 'ab'.repeat(32);
// The registered Tron CAIP-2 id (ChainAgnostic namespaces, tron/caip2.md),
// kept as a literal so the tests fail if the mirror regresses to another id.
const TRON_EXECUTION_DEST = 'tron:728126428';

function padded(text: string | Uint8Array, width: number): Uint8Array {
  const out = new Uint8Array(width);
  out.set(typeof text === 'string' ? new TextEncoder().encode(text) : text);
  return out;
}

const FAMILIES = [
  ['EVM', TxParamType.evmType2, 'eip155:1'],
  ['Tron', TxParamType.tronTriggerSmartContract, TRON_EXECUTION_DEST],
] as const;

function record(
  txParamType: number,
  dest: string,
  overrides: Partial<AnySignBidirectionalEvent> = {}
): AnySignBidirectionalEvent {
  return {
    keyVersion: 2n,
    sender: contractAddressFromHex(READ_ADDRESS),
    path: new Uint8Array(32).fill(0x07),
    algo: 0,
    txParamType,
    txParams: {} as never,
    executionDest: padded(dest, 64),
    signatureDest: 0,
    params: new Uint8Array(64),
    outputDeserializationSchema: new Uint8Array(0),
    respondSerializationSchema: new Uint8Array(0),
    ...overrides,
  } as AnySignBidirectionalEvent;
}

const REFUSALS: [string, Partial<AnySignBidirectionalEvent>, RegExp][] = [
  [
    'a sender other than the address it was read from',
    { sender: contractAddressFromHex('cd'.repeat(32)) },
    /does not match the address it was read from/,
  ],
  ['key_version 0', { keyVersion: 0n }, /key_version 0/],
  ['key_version 1', { keyVersion: 1n }, /unsupported key_version 1/],
  [
    'a key_version above the latest',
    { keyVersion: 3n },
    /unsupported key_version 3/,
  ],
  ['a non-ecdsa algo', { algo: 1 }, /unsupported algo/],
  [
    'a signature_dest other than unused',
    { signatureDest: 1 },
    /unsupported signature_dest/,
  ],
  [
    'non-zero params',
    { params: padded(Uint8Array.from([1]), 64) },
    /params is reserved/,
  ],
  [
    'an execution_dest with an interior NUL',
    { executionDest: padded('eip155\0:1', 64) },
    /interior NUL/,
  ],
  [
    'an execution_dest that is not UTF-8',
    { executionDest: padded(Uint8Array.from([0xff]), 64) },
    /not valid UTF-8/,
  ],
];

for (const [family, txParamType, dest] of FAMILIES) {
  test(`a clean ${family} record is admitted`, () => {
    assert.equal(
      midnightRequestRejection(record(txParamType, dest), READ_ADDRESS),
      undefined
    );
    assert.equal(
      midnightRequestRejection(
        record(txParamType, dest),
        '0x' + READ_ADDRESS.toUpperCase()
      ),
      undefined
    );
    assert.equal(
      midnightRequestRejection(
        record(txParamType, dest, { path: new Uint8Array(32) }),
        READ_ADDRESS
      ),
      undefined
    );
  });

  test(`a ${family} record whose execution_dest names the other family is refused`, () => {
    const other =
      dest === TRON_EXECUTION_DEST ? 'eip155:1' : TRON_EXECUTION_DEST;
    assert.match(
      midnightRequestRejection(record(txParamType, other), READ_ADDRESS) ?? '',
      /does not name/
    );
  });

  test(`a ${family} record whose execution_dest is another network of its family is refused`, () => {
    const testnet =
      dest === TRON_EXECUTION_DEST ? 'tron:nile' : 'eip155:11155111';
    assert.match(
      midnightRequestRejection(record(txParamType, testnet), READ_ADDRESS) ??
        '',
      /does not name/
    );
  });

  for (const [name, overrides, reason] of REFUSALS) {
    test(`a ${family} record with ${name} is refused`, () => {
      assert.match(
        midnightRequestRejection(
          record(txParamType, dest, overrides),
          READ_ADDRESS
        ) ?? '',
        reason
      );
    });
  }
}

test('the key version 1 reserved response-key path is admitted at key version 2', () => {
  // The MPC lifts the reserved-path rule at key_version >= 2
  // (chain-midnight convert.rs), so the old reserved bytes are an ordinary path here.
  const path = padded('midnight response key', 32);
  assert.equal(
    midnightRequestRejection(
      record(TxParamType.tronTriggerSmartContract, TRON_EXECUTION_DEST, {
        path,
      }),
      READ_ADDRESS
    ),
    undefined
  );
});

const CONFIG: ServerConfig = {
  disableSolana: true,
  solanaRpcUrl: 'http://unused.invalid',
  evmRpcUrl: 'http://unused.invalid',
  mpcRootKey: '0x' + '01'.repeat(32),
  isDevnet: false,
  bitcoinNetwork: 'regtest',
  midnightIndexerUrl: 'http://unused.invalid',
  midnightSignerContractAddress: 'unused',
  midnightResponderContractAddress: 'unused',
  tronRpcUrl: 'http://unused.invalid:9090',
};

for (const [family, txParamType, dest] of FAMILIES) {
  for (const [name, overrides] of REFUSALS) {
    test(`the server never signs a ${family} request with ${name}`, async (t) => {
      const evmBuilds = t.mock.method(
        MidnightMonitor.prototype,
        'buildSerializedTransaction',
        () => {
          throw new Error('an inadmissible request reached the EVM builder');
        }
      );
      const tronSignatures = t.mock.method(
        MidnightMonitor.prototype,
        'postTronSignature',
        async () => {}
      );
      const watches = t.mock.method(TronWatcher.prototype, 'watch', () => {});
      const server = new ChainSignatureServer(CONFIG);
      await server['handleMidnightSigningRequest']({
        predecessor: READ_ADDRESS,
        requestId: new Uint8Array(32).fill(0x33),
        calldata: { words: [] },
        caip2Id: dest,
        keyVersion: 2,
        path: new Uint8Array(32),
        algo: 'ecdsa',
        dest: 'unused',
        params: new Uint8Array(64),
        outputDeserializationSchema: new Uint8Array(0),
        signetRequest: record(txParamType, dest, overrides),
      });
      assert.equal(evmBuilds.mock.callCount(), 0);
      assert.equal(tronSignatures.mock.callCount(), 0);
      assert.equal(watches.mock.callCount(), 0);
    });
  }
}
