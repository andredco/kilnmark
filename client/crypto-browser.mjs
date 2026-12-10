import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { Buffer } from 'buffer';

const spkiPrefix = Buffer.from('30820532300b06096086480165030403110382052100', 'hex');
export const sha256Hex = (bytes) => Buffer.from(sha256(bytes)).toString('hex');
export function isMlDsa44Key(der) {
  return (
    der.length === spkiPrefix.length + 1312 &&
    Buffer.from(der.subarray(0, spkiPrefix.length)).equals(spkiPrefix)
  );
}
export function verifyMlDsa44(der, message, signature) {
  return isMlDsa44Key(der) && ml_dsa44.verify(signature, message, der.subarray(spkiPrefix.length));
}

export function createOwnerKey() {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  try {
    const der = Buffer.concat([spkiPrefix, ml_dsa44.keygen(seed).publicKey]);
    const backup = Buffer.concat([Buffer.from('3034020100300b060960864801650304031104228020', 'hex'), seed])
      .toString('base64')
      .match(/.{1,64}/g)
      .join('\n');
    return {
      owner: der.toString('base64'),
      ownerBackup: '-----BEGIN PRIVATE KEY-----\n' + backup + '\n-----END PRIVATE KEY-----\n',
      ownerFingerprint: sha256Hex(der),
    };
  } finally {
    seed.fill(0);
  }
}
