import { jwtVerify, SignJWT } from "jose";

const ALGORITHM = "HS256";
const ISSUER = "krikbuzz";

/** Issues and checks login tokens. A token says who someone is, never what they may do. */
export function createTokens(secret: string) {
  const key = new TextEncoder().encode(secret);
  return {
    issue: (userId: string) =>
      new SignJWT()
        .setProtectedHeader({ alg: ALGORITHM })
        .setIssuer(ISSUER)
        .setSubject(userId)
        .setIssuedAt()
        .setExpirationTime("7d")
        .sign(key),

    /** The user's id, or null if the token is forged, altered or expired. */
    async verify(token: string): Promise<string | null> {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: [ALGORITHM],
          issuer: ISSUER,
          requiredClaims: ["sub", "exp"],
        });
        return payload.sub ?? null;
      } catch {
        return null;
      }
    },
  };
}
