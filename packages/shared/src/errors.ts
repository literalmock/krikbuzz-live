/** The one shape every API error uses. */
export interface ApiError {
  error: { code: string; message: string };
}
