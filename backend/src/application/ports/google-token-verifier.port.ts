export interface GoogleAuthCredentials {
  idToken?: string;
  accessToken?: string;
}

export interface VerifiedGoogleIdentity {
  googleSub: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
}

export interface IGoogleTokenVerifierPort {
  verify(credentials: GoogleAuthCredentials): Promise<VerifiedGoogleIdentity>;
}
