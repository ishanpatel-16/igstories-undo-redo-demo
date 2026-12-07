/**
 * For background work nothing waits on (refreshes, telemetry): log the failure so it stays visible
 * in development instead of disappearing.
 */
export const logError = (context: string) => (error: unknown) => {
  console.warn(`${context} failed:`, error);
};
