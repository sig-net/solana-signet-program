import { ethers } from 'ethers';
import {
  assembleCalldata,
  buildTronRawTransaction,
  deriveBidirectionalEpsilon,
  isEvmContractCall,
  type SignBidirectionalEvent,
  type TronTriggerSmartContractTxParams,
  tronAddressFromEvm,
  tronTransactionId,
} from '@sig-net/midnight';
import { CryptoUtils } from '../CryptoUtils';
import { outputSchemaRejection } from '../shared/OutputSchemaRejection';

export function signTronRequest(
  txParams: TronTriggerSmartContractTxParams,
  predecessor: string,
  pathHex: string,
  mpcRootKey: string
): SignedTronRequest {
  const derivedPrivateKey = CryptoUtils.deriveSigningKeyFromEpsilon(
    deriveBidirectionalEpsilon(predecessor, pathHex),
    mpcRootKey
  );
  const signingKey = new ethers.SigningKey(derivedPrivateKey);
  const evmAddress = ethers.computeAddress(signingKey.publicKey);
  const owner = tronAddressFromEvm(evmAddress);
  const raw = buildTronRawTransaction(txParams, owner);
  const txid = tronTransactionId(raw);
  const signature = signingKey.sign(txid);
  return {
    raw,
    txid: ethers.hexlify(txid).slice(2),
    owner,
    evmAddress,
    signature,
  };
}

export interface SignedTronRequest {
  raw: Uint8Array;
  txid: string;
  owner: Uint8Array;
  evmAddress: string;
  signature: ethers.Signature;
}

export function tronRequestRejection(
  request: Pick<
    SignBidirectionalEvent<TronTriggerSmartContractTxParams>,
    'outputDeserializationSchema' | 'txParams'
  >
): string | undefined {
  return outputSchemaRejection(
    request.outputDeserializationSchema,
    tronIsContractCall(request.txParams)
  );
}

export function tronIsContractCall(
  txParams: Pick<TronTriggerSmartContractTxParams, 'calldata'>
): boolean {
  return isEvmContractCall(assembleCalldata(txParams.calldata));
}
