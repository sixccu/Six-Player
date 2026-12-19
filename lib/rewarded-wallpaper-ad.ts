import { Platform } from "react-native";
import {
  AdEventType,
  MobileAds,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
} from "react-native-google-mobile-ads";

export const ADMOB_ANDROID_APP_ID = "ca-app-pub-7332861745212892~7854295359";
export const ADMOB_ANDROID_REWARDED_UNIT_ID = "ca-app-pub-7332861745212892/7882728862";

const rewardedUnitId = __DEV__ ? TestIds.REWARDED : ADMOB_ANDROID_REWARDED_UNIT_ID;

let initializationPromise: Promise<unknown> | null = null;
let activeRewardRequest: Promise<boolean> | null = null;

async function initializeAds() {
  if (!initializationPromise) {
    initializationPromise = MobileAds().initialize().catch((error: unknown) => {
      initializationPromise = null;
      throw error;
    });
  }
  return initializationPromise;
}

/**
 * Exibe um anúncio premiado e resolve true somente quando o SDK confirmar a
 * recompensa. Cada chamada cria uma nova solicitação: trocar o wallpaper
 * novamente exige assistir outro anúncio.
 */
export async function showRewardedWallpaperAd(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  if (activeRewardRequest) return activeRewardRequest;

  activeRewardRequest = (async () => {
    await initializeAds();

    return new Promise<boolean>((resolve) => {
      const rewarded = RewardedAd.createForAdRequest(rewardedUnitId, {
        requestNonPersonalizedAdsOnly: true,
      });
      let earnedReward = false;
      let settled = false;
      const cleanups: Array<() => void> = [];

      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        cleanups.forEach((remove) => remove());
        resolve(result);
      };

      cleanups.push(
        rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => {
          void rewarded.show().catch(() => finish(false));
        }),
        rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
          earnedReward = true;
        }),
        rewarded.addAdEventListener(AdEventType.CLOSED, () => finish(earnedReward)),
        rewarded.addAdEventListener(AdEventType.ERROR, () => finish(false)),
      );

      try {
        rewarded.load();
      } catch {
        finish(false);
      }
    });
  })().catch(() => false);

  try {
    return await activeRewardRequest;
  } finally {
    activeRewardRequest = null;
  }
}
