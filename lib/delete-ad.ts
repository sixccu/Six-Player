export const DELETE_AD_LAST_SHOWN_KEY = "one.deleteAd.lastShown.v1";

export function getLocalDayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shouldShowDeleteAd(lastShownDay: string | null | undefined, today = getLocalDayKey()) {
  return lastShownDay !== today;
}
