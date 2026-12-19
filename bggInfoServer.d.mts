export interface BggServerInfo {
  title?: string;
  subtitle?: string;
  publishedYear?: number;
  players?: string;
  duration?: number | string;
  playTime?: number | string;
  weight?: number;
  imageUrl?: string;
  bggUrl?: string;
  subtype?: string;
}

export function findGameInDataFile(bggId: string): BggServerInfo | null;
export function findGameInExtraInfo(bggId: string): BggServerInfo | null;
export function lookupBggServerInfo(
  bggId: string,
  options?: { liveOnly?: boolean }
): Promise<BggServerInfo | null>;
