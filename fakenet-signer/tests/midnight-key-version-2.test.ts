import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ethers } from 'ethers';
import {
  contractAddressFromHex,
  formatSecp256k1PublicKey,
  TxParamType,
} from '@sig-net/midnight';
import {
  deriveMidnightResponseSecretKey,
  secp256k1PublicKeyOf,
} from '@sig-net/midnight/testing';
import {
  MidnightMonitor,
  type MidnightSigningRequest,
} from '../src/modules/MidnightMonitor';
import { ChainSignatureServer } from '../src/server/ChainSignatureServer';
import type { ServerConfig } from '../src/types';

// Computed by the MPC's derive_epsilon at sig-net/mpc commit b8a1744e (the v2-vectors probe): chain midnight, key version 2.
const ROOT_SECRET_KEY =
  '1111111111111111111111111111111111111111111111111111111111111111';
const SENDER =
  'abf32e141d471192a834779b0a8960aa05a7f94534564f477420eef80f588c48';
const PATH = '7661756c74000000000000000000000000000000000000000000000000000000';
const BIDIRECTIONAL_CHILD_PUBLIC_KEY =
  '04de1ef3cab229477a6d6fb92612e48c3980fadb378445b2289e0fdaf6b6aa05b7768fbc6479245c9cb156a832eae7140fb5cf45efce90376e8e3143b3fa304d3a';
const ATTESTATION_CHILD_PUBLIC_KEY =
  '04a54b896fdab847390fa4fa6f30cd1a55d3913e60fa7e904e85efc21296e150c87d586a3697da37a18ff8a0b0acd793eb852d48f5d0faa5d2c9842f8365e6cfd1';

const CONFIG: ServerConfig = {
  disableSolana: true,
  solanaRpcUrl: 'http://unused.invalid',
  evmRpcUrl: 'http://unused.invalid',
  mpcRootKey: '0x' + ROOT_SECRET_KEY,
  isDevnet: false,
  bitcoinNetwork: 'regtest',
  midnightIndexerUrl: 'http://unused.invalid',
  midnightSignerContractAddress: 'unused',
  midnightResponderContractAddress: 'unused',
};

function paddedAscii(text: string): Uint8Array {
  const out = new Uint8Array(64);
  out.set(new TextEncoder().encode(text));
  return out;
}
const REQUEST: MidnightSigningRequest = {
  predecessor: SENDER,
  requestId: new Uint8Array(32).fill(0x33),
  evmParams: {
    evmTo: new Uint8Array(20).fill(0x11),
    evmChainId: 1n,
    evmNonce: 7n,
    evmGasLimit: 21_000n,
    evmMaxFee: 1n,
    evmPriorityFee: 1n,
    evmValue: 0n,
  },
  calldata: { words: [] },
  caip2Id: 'eip155:1',
  keyVersion: 2,
  path: ethers.getBytes('0x' + PATH),
  algo: 'ecdsa',
  dest: 'ethereum',
  params: new Uint8Array(0),
  outputDeserializationSchema: new TextEncoder().encode('[]'),
  // A real record: admission reads the version, sender, dest and schemas off it.
  signetRequest: {
    keyVersion: 2n,
    sender: contractAddressFromHex(SENDER),
    path: ethers.getBytes('0x' + PATH),
    algo: 0,
    txParamType: TxParamType.evmType2,
    txParams: {} as never,
    executionDest: paddedAscii('eip155:1'),
    signatureDest: 0,
    params: new Uint8Array(64),
    outputDeserializationSchema: new TextEncoder().encode('[]'),
    respondSerializationSchema: new Uint8Array(0),
  },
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

// Version refusals live in midnight-request-admission.test.ts (its REFUSALS
// table plus the server-never-signs loop), which cover both families.

test("Midnight request at key version 2 is signed with the MPC's bidirectional key", async (t) => {
  t.mock.method(ethers.JsonRpcProvider.prototype, 'getBlock', async () => ({
    number: 100,
  }));
  t.mock.method(
    MidnightMonitor.prototype,
    'buildSerializedTransaction',
    () => REQUEST_TX
  );
  const posted = t.mock.method(
    MidnightMonitor.prototype,
    'broadcastSignedTransaction',
    async () => {}
  );

  await new ChainSignatureServer(CONFIG)['handleMidnightSigningRequest'](
    REQUEST
  );

  assert.equal(posted.mock.callCount(), 1);
  const posting = posted.mock.calls[0]?.arguments[0];
  assert.ok(posting);
  assert.equal(
    ethers.Transaction.from(posting.signedTransaction).from,
    ethers.computeAddress('0x' + BIDIRECTIONAL_CHILD_PUBLIC_KEY)
  );
});

test("Midnight attestation key is the MPC's attestation key", () => {
  const publicKey = formatSecp256k1PublicKey(
    secp256k1PublicKeyOf(
      deriveMidnightResponseSecretKey(
        ethers.getBytes('0x' + ROOT_SECRET_KEY),
        SENDER
      )
    )
  );
  assert.equal(publicKey.replace(/^0x/, ''), ATTESTATION_CHILD_PUBLIC_KEY);
});
