export interface JwtPayload {
  sub: number;
  email: string;
}

export interface Session {
  id: number;
  email: string;
}
