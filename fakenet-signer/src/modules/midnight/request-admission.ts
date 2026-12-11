import {
  type AnySignBidirectionalEvent,
  bytesToHex,
  isTronRequest,
  MPCDestination,
  MPCSignatureAlgorithm,
} from '@sig-net/midnight';
import { CryptoUtils } from '../CryptoUtils';

export function midnightRequestRejection(
  record: AnySignBidirectionalEvent,
  readAddress: string
): string | undefined {
  const sender = bytesToHex(record.sender.bytes);
  const read = readAddress.replace(/^0x/i, '').toLowerCase();
  if (sender !== read) {
    return `record sender ${sender} does not match the address it was read from ${read}`;
  }
  try {
    CryptoUtils.assertBidirectionalKeyVersion(Number(record.keyVersion));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (record.algo !== MPCSignatureAlgorithm.ecdsa) {
    return `unsupported algo ${record.algo}`;
  }
  if (record.signatureDest !== MPCDestination.unused) {
    return `unsupported signature_dest ${record.signatureDest}`;
  }
  let caip2Id: string;
  try {
    caip2Id = renderPaddedAscii(record.executionDest, 'execution_dest');
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (record.params.some((byte) => byte !== 0)) {
    return `params is reserved and must be blank, got ${bytesToHex(record.params)}`;
  }
  const isTron = isTronRequest(record);
  if (caip2Id !== (isTron ? TRON_EXECUTION_DEST : ETHEREUM_EXECUTION_DEST)) {
    return `execution_dest ${caip2Id} does not name ${isTron ? 'Tron' : 'Ethereum'}, the chain family the record's tx_params assemble for`;
  }
  return undefined;
}

const ETHEREUM_EXECUTION_DEST = 'eip155:1';
const TRON_EXECUTION_DEST = 'tron:728126428';

function renderPaddedAscii(bytes: Uint8Array, field: string): string {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  const trimmed = bytes.subarray(0, end);
  if (trimmed.includes(0)) {
    throw new Error(`${field} has an interior NUL: ${bytesToHex(bytes)}`);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(trimmed);
  } catch {
    throw new Error(`${field} is not valid UTF-8: ${bytesToHex(bytes)}`);
  }
}
