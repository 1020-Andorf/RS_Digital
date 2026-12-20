import { createRemoteJWKSet, jwtVerify } from 'jose';
const domainCache = new Map();

export async function accessIdentity(request, env) {
  if (!env.POLICY_AUD || env.POLICY_AUD.startsWith('BITTE-') || !env.TEAM_DOMAIN || env.TEAM_DOMAIN.includes('BITTE-')) throw Object.assign(new Error('Access-Konfiguration fehlt'),{status:503});
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw Object.assign(new Error('Anmeldung über Cloudflare Access erforderlich'),{status:401});
  const issuer = env.TEAM_DOMAIN.replace(/\/$/,'');
  if (!domainCache.has(issuer)) domainCache.set(issuer,createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  let payload;
  try { ({payload} = await jwtVerify(token,domainCache.get(issuer),{issuer,audience:env.POLICY_AUD,algorithms:['RS256']})); }
  catch { throw Object.assign(new Error('Ungültige oder abgelaufene Anmeldung'),{status:401}); }
  const email = typeof payload.email === 'string' ? payload.email : '';
  if (!email) throw Object.assign(new Error('Access-Konto ohne E-Mail'),{status:403});
  return {email};
}
