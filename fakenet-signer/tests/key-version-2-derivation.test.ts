import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import { CryptoUtils } from '../src/modules/CryptoUtils';
import { EthereumMonitor } from '../src/modules/ethereum/EthereumMonitor';
import { ChainSignatureServer } from '../src/server/ChainSignatureServer';
import type { ServerConfig, SignBidirectionalEvent } from '../src/types';

// Computed by the MPC's derive_epsilon at sig-net/mpc commit b8a1744e (the v2-vectors probe).
const ROOT_SECRET_KEY =
  '0x1111111111111111111111111111111111111111111111111111111111111111';
const SENDER = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const PATH = "m/44'/60'/0'/0/0";
const BIDIRECTIONAL = {
  purpose: 'bidirectional',
  epsilon: () => CryptoUtils.deriveBidirectionalEpsilon(SENDER, PATH),
  signingKey: () =>
    CryptoUtils.deriveBidirectionalSigningKey(PATH, SENDER, ROOT_SECRET_KEY, 2),
  expectedEpsilon:
    '474165cf4d4d31d9c500c44093989b7a31c9b275fab6b4ce08198037a598feb4',
  expectedChildPublicKey:
    '04d56ca3212bf16383e6e03dbb060f399f00134c86e926a063006a970c7bbb07b4677e25c0d80fe9f09a75026b3123ceb109fa12ed9fb55900f5e4fd41494132fd',
};
const ATTESTATION = {
  purpose: 'attestation',
  epsilon: () => CryptoUtils.deriveAttestationEpsilon(SENDER),
  signingKey: () =>
    CryptoUtils.deriveAttestationSigningKey(SENDER, ROOT_SECRET_KEY),
  expectedEpsilon:
    '825a86d29fd9a89e84eae077feb9513058e9a0db37e716e3100ee61cf51f268f',
  expectedChildPublicKey:
    '04de45860d84ce48a40f69b3019422ef2cf1c9188a77e5808b5543d636bc0d0201f9f557b87c8c3ba1e77c4500fcbaee23b316ac80421d92e0bf3b55cf4737a157',
};
const VECTORS = [BIDIRECTIONAL, ATTESTATION];

for (const row of VECTORS) {
  test(`key version 2 ${row.purpose} epsilon matches the MPC`, () => {
    assert.equal(
      row.epsilon().toString(16).padStart(64, '0'),
      row.expectedEpsilon
    );
  });

  test(`key version 2 ${row.purpose} key matches the MPC`, () => {
    const publicKey = new ethers.SigningKey(row.signingKey()).publicKey;
    assert.equal(publicKey.slice(2), row.expectedChildPublicKey);
  });
}

test('a bidirectional response is signed with the MPC attestation key', async (t) => {
  t.mock.method(console, 'log', () => undefined);
  const requestId = new Uint8Array(32).fill(0x33);
  const serializedOutput = Uint8Array.from([1, 2, 3]);

  const signature = await CryptoUtils.signBidirectionalResponse(
    requestId,
    serializedOutput,
    ROOT_SECRET_KEY,
    SENDER
  );

  const signer = ethers.SigningKey.recoverPublicKey(
    ethers.keccak256(ethers.concat([requestId, serializedOutput])),
    {
      r: ethers.hexlify(Uint8Array.from(signature.bigR.x)),
      s: ethers.hexlify(Uint8Array.from(signature.s)),
      v: 27 + signature.recoveryId,
    }
  );
  assert.equal(signer.slice(2), ATTESTATION.expectedChildPublicKey);
});

const REFUSALS = [
  { keyVersion: 0, message: 'key version 0: predates bidirectional keys' },
  { keyVersion: 1, message: 'key version 1: predates bidirectional keys' },
  { keyVersion: 3, message: 'key version 3 is not supported' },
];

for (const row of REFUSALS) {
  test(`a bidirectional request at key version ${row.keyVersion} is refused`, () => {
    assert.throws(
      () => CryptoUtils.assertBidirectionalKeyVersion(row.keyVersion),
      { message: row.message }
    );
    assert.throws(
      () =>
        CryptoUtils.deriveBidirectionalSigningKey(
          PATH,
          SENDER,
          ROOT_SECRET_KEY,
          row.keyVersion
        ),
      { message: row.message }
    );
  });
}

test('a bidirectional request at a key version that is not an integer is refused', () => {
  for (const keyVersion of [NaN, '2', 2.5, undefined]) {
    assert.throws(() => CryptoUtils.assertBidirectionalKeyVersion(keyVersion), {
      message: `key version ${String(keyVersion)} is not supported`,
    });
  }
});

test('a bidirectional request at key version 2 is accepted', () => {
  assert.doesNotThrow(() => CryptoUtils.assertBidirectionalKeyVersion(2));
});

const CONFIG: ServerConfig = {
  disableSolana: true,
  solanaRpcUrl: 'http://unused.invalid',
  evmRpcUrl: 'http://unused.invalid',
  mpcRootKey: ROOT_SECRET_KEY,
  isDevnet: false,
  bitcoinNetwork: 'regtest',
  midnightIndexerUrl: 'http://unused.invalid',
  midnightSignerContractAddress: 'unused',
  midnightResponderContractAddress: 'unused',
};
const REQUEST_TX = ethers.getBytes(
  ethers.Transaction.from({
    type: 2,
    chainId: 1,
    nonce: 7,
    gasLimit: 21_000,
    maxFeePerGas: 1,
    maxPriorityFeePerGas: 1,
    value: 0,
    data: '0x',
    to: '0x' + '11'.repeat(20),
  }).unsignedSerialized
);
const EVENT: SignBidirectionalEvent = {
  sender: 'unused',
  serializedTransaction: REQUEST_TX,
  caip2Id: 'eip155:1',
  keyVersion: 2,
  path: 'path',
  algo: 'ecdsa',
  dest: 'ethereum',
  params: '',
  outputDeserializationSchema: Buffer.from('[]'),
  respondSerializationSchema: Buffer.from('{"struct":{"ok":"bool"}}'),
};

for (const row of REFUSALS) {
  test(`handleSignBidirectional drops a request at key version ${row.keyVersion} unsigned`, async (t) => {
    const signed = t.mock.method(CryptoUtils, 'signMessage');
    const warned = t.mock.method(console, 'warn', () => undefined);
    const server = new ChainSignatureServer(CONFIG);

    await server['handleSignBidirectional']({
      ...EVENT,
      keyVersion: row.keyVersion,
    });

    assert.equal(signed.mock.callCount(), 0);
    assert.ok(
      warned.mock.calls.some((call) =>
        String(call.arguments[0]).includes(row.message)
      )
    );
  });
}

test('handleSignBidirectional signs a key version 2 request with the MPC bidirectional key', async (t) => {
  t.mock.method(console, 'log', () => undefined);
  t.mock.method(ethers.JsonRpcProvider.prototype, 'getBlock', async () => ({
    number: 100,
  }));
  const recorded = t.mock.method(
    EthereumMonitor,
    'recordSignedTransaction',
    () => undefined
  );
  const server = new ChainSignatureServer(CONFIG);
  // A stand-in for the Solana program the signature is posted to.
  server['connection'] = {} as never;
  server['wallet'] = { publicKey: 'responder' } as never;
  server['program'] = {
    methods: {
      respond: () => ({ accounts: () => ({ rpc: async () => 'tx' }) }),
    },
  } as never;

  await server['handleSignBidirectional']({
    ...EVENT,
    sender: SENDER,
    path: PATH,
  });

  assert.equal(recorded.mock.callCount(), 1);
  assert.equal(
    recorded.mock.calls[0]?.arguments[0]?.from,
    ethers.computeAddress('0x' + BIDIRECTIONAL.expectedChildPublicKey)
  );
});
