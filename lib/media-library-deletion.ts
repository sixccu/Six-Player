export type MediaDeletionResult = {
  deletedIds: string[];
  failedIds: string[];
};

/**
 * Delete external MediaLibrary assets one at a time. Android may show a scoped-
 * storage consent dialog for each asset; any rejection/cancel is retained as a
 * failure so callers do not remove the file from their own trash records.
 */
export async function deleteMediaLibraryAssets(
  assetIds: string[],
  deleteAsset: (assetId: string) => Promise<boolean>,
): Promise<MediaDeletionResult> {
  const uniqueIds = Array.from(new Set(assetIds.filter((id) => typeof id === "string" && id.trim().length > 0)));
  const deletedIds: string[] = [];
  const failedIds: string[] = [];

  for (const assetId of uniqueIds) {
    try {
      if (await deleteAsset(assetId)) deletedIds.push(assetId);
      else failedIds.push(assetId);
    } catch {
      failedIds.push(assetId);
    }
  }

  return { deletedIds, failedIds };
}
