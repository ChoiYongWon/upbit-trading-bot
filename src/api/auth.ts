import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'node:crypto';
import querystring from 'node:querystring';

export function createToken(accessKey: string, secretKey: string): string {
  const payload = {
    access_key: accessKey,
    nonce: uuidv4(),
  };
  return jwt.sign(payload, secretKey, { algorithm: 'HS256' });
}

export function createTokenWithQuery(
  accessKey: string,
  secretKey: string,
  params: Record<string, string>,
): string {
  const query = querystring.stringify(params);
  const hash = crypto.createHash('sha512').update(query, 'utf-8').digest('hex');

  const payload = {
    access_key: accessKey,
    nonce: uuidv4(),
    query_hash: hash,
    query_hash_alg: 'SHA512',
  };
  return jwt.sign(payload, secretKey, { algorithm: 'HS256' });
}
