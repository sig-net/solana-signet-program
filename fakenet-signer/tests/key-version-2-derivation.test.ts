import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import { CryptoUtils } from '../src/modules/CryptoUtils';
import { EthereumMonitor } from '../src/modules/ethereum/EthereumMonitor';
import { ChainSignatureServer } from '../src/server/ChainSignatureServer';
import type {
  ServerConfig,
  SignatureRequestedEvent,
  SignatureResponse,
  SignBidirectionalEvent,
} from '../src/types';
import { PublicKey } from '@solana/web3.js';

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

const PLAIN_EVENT: SignatureRequestedEvent = {
  sender: new PublicKey(SENDER),
  payload: Array.from({ length: 32 }, (_, i) => i + 1),
  keyVersion: 2,
  deposit: 0n,
  chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  path: PATH,
  algo: '',
  dest: '',
  params: '',
  feePayer: null,
};

function serverPostingTo(
  responses: SignatureResponse[][]
): ChainSignatureServer {
  const server = new ChainSignatureServer(CONFIG);
  // A stand-in for the Solana program the signature is posted to.
  server['connection'] = {} as never;
  server['wallet'] = { publicKey: 'responder' } as never;
  server['program'] = {
    methods: {
      respond: (_ids: number[][], signatures: SignatureResponse[]) => {
        responses.push(signatures);
        return { accounts: () => ({ rpc: async () => 'tx' }) };
      },
    },
  } as never;
  return server;
}

test('handleSignatureRequest signs a key version 2 request with the MPC plain key', async (t) => {
  t.mock.method(console, 'log', () => undefined);
  const responses: SignatureResponse[][] = [];

  await serverPostingTo(responses)['handleSignatureRequest'](PLAIN_EVENT);

  const signature = responses[0]?.[0];
  assert.ok(signature);
  const signer = ethers.SigningKey.recoverPublicKey(
    Uint8Array.from(PLAIN_EVENT.payload),
    {
      r: ethers.hexlify(Uint8Array.from(signature.bigR.x)),
      s: ethers.hexlify(Uint8Array.from(signature.s)),
      v: 27 + signature.recoveryId,
    }
  );
  // keccak256 of SENDER's key version 2 plain path for PATH, mod n (cast keccak).
  const expected = CryptoUtils.deriveSigningKeyFromEpsilon(
    0x2d38d414c4823bf6af5bca38aa6979b5663bcae0a0ff283ef34635c0371248a9n,
    ROOT_SECRET_KEY
  );
  assert.equal(signer, new ethers.SigningKey(expected).publicKey);
});

for (const keyVersion of [0, 1, 3]) {
  test(`handleSignatureRequest drops a plain request at key version ${keyVersion} unsigned`, async (t) => {
    t.mock.method(console, 'log', () => undefined);
    const warned = t.mock.method(console, 'warn', () => undefined);
    const responses: SignatureResponse[][] = [];

    await serverPostingTo(responses)['handleSignatureRequest']({
      ...PLAIN_EVENT,
      keyVersion,
    });

    assert.equal(responses.length, 0);
    assert.ok(
      warned.mock.calls.some((call) =>
        String(call.arguments[0]).includes(
          `key version ${keyVersion} is not supported`
        )
      )
    );
  });
}

test('handleSignatureRequest leaves a request it fails to sign to the retry path', async (t) => {
  t.mock.method(console, 'log', () => undefined);
  t.mock.method(CryptoUtils, 'derivePlainSigningKey', async () => {
    throw new Error('derivation failed');
  });
  const responses: SignatureResponse[][] = [];

  await assert.rejects(
    serverPostingTo(responses)['handleSignatureRequest'](PLAIN_EVENT),
    { message: 'derivation failed' }
  );
  assert.equal(responses.length, 0);
});
